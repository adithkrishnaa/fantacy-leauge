const asyncHandler = require("express-async-handler");
const prisma = require("../config/prisma");
const bcrypt = require("bcryptjs");
const { addToWhatsappQueue } = require('../services/queueService');
const { parseHouseShares } = require('../utils/moneyPolicy');

// @desc    Add a new club
// @route   POST /api/clubs
// @access  Private/Admin
const addClub = asyncHandler(async (req, res) => {
  try {
    console.log("Received Data:", req.body); // Log request body

    const { clubName, managerFirstName, managerLastName, managerEmail, countryCode, managerPhone, managerShare, adminShare, managerPassword } = req.body;

    if (!clubName || !managerFirstName || !managerLastName || !managerEmail || !countryCode || !managerPhone || !managerPassword) {
      console.log("Validation Error: Missing fields");
      return res.status(400).json({ message: "All fields are required.", error: "All fields are required." });
    }
    // A share of 0 is valid (the other party takes the whole remainder), so
    // shares are checked as numbers rather than truthiness.
    let shares;
    try {
      shares = parseHouseShares(managerShare, adminShare);
    } catch (e) {
      return res.status(400).json({ message: e.message, error: e.message });
    }

    // Check if the manager already exists
    let manager = await prisma.user.findUnique({ where: { phoneNumber: managerPhone } });

    if (!manager) {
      console.log("Manager not found, creating a new user...");
      const hashedPassword = await bcrypt.hash(managerPassword, 10);
      const managerUserId = require('crypto').randomUUID();
      manager = await prisma.user.create({
        data: {
          id: managerUserId,
          firstName: managerFirstName,
          lastName: managerLastName,
          email: managerEmail,
          countryCode: countryCode,
          phoneNumber: managerPhone,
          password: hashedPassword,
          userType: "Manager",
        }
      });
    } else {
      console.log("Manager exists, updating user type if necessary...");
      if (manager.userType !== "Manager") {
        manager = await prisma.user.update({
          where: { id: manager.id },
          data: { userType: "Manager" }
        });
      }
    }

    console.log("Creating new club...");
    const clubId = require('crypto').randomUUID();
    const club = await prisma.club.create({
      data: {
        id: clubId,
        clubName,
        managerFirstName,
        managerLastName,
        managerEmail,
        managerPhone,
        managerShare: shares.managerShare,
        adminShare: shares.adminShare,
        user: manager.id,
      }
    });

    console.log("Club created successfully!", club);

    // Notify the new manager. WhatsApp notifications are currently disabled, so
    // addToWhatsappQueue is a no-op shim (see services/queueService.js).
    const message = `
### **1️⃣ 🎉 Welcome to FantasyLeague7!**

📢 Congratulations! You have been added as the **Manager** of **${clubName}**.

🔑 **Login Details:**
👤 Username: *${managerPhone}*
🔒 Password: *${managerPassword}*

🔗 **Access Your Dashboard:** https://fantacyleauge.com/dashboard

🏏 Lead your team to victory and dominate the league!
    `.trim();

    await addToWhatsappQueue(countryCode, managerPhone, message);

    res.status(201).json({ message: "Club added successfully!", club: { ...club, _id: club.id } });
  } catch (error) {
    console.error("Error adding club:", error);
    res.status(500).json({ error: "Internal Server Error", details: error.message });
  }
});

// @desc    Get all clubs with manager details
// @route   GET /api/clubs
// @access  Private/Admin
const getClubs = asyncHandler(async (req, res) => {
  const clubs = await prisma.club.findMany({
    include: {
      User_Club_userToUser: {
        select: { id: true, firstName: true, lastName: true, email: true, phoneNumber: true }
      }
    }
  });

  const formattedClubs = clubs.map(club => ({
    ...club,
    _id: club.id,
    user: club.User_Club_userToUser ? {
      ...club.User_Club_userToUser,
      _id: club.User_Club_userToUser.id
    } : null
  }));

  res.json(formattedClubs);
});

// @desc    Get a single club by ID
// @route   GET /api/clubs/:id
// @access  Private/Admin
const getClubById = asyncHandler(async (req, res) => {
  const club = await prisma.club.findUnique({
    where: { id: req.params.id },
    include: {
      User_Club_userToUser: {
        select: { id: true, firstName: true, lastName: true, email: true, phoneNumber: true }
      }
    }
  });

  if (!club) {
    res.status(404);
    throw new Error("Club not found");
  }

  res.json({
    ...club,
    _id: club.id,
    user: club.User_Club_userToUser ? {
      ...club.User_Club_userToUser,
      _id: club.User_Club_userToUser.id
    } : null
  });
});

// @desc    Update club details
// @route   PUT /api/clubs/:id
// @access  Private/Admin
const updateClub = asyncHandler(async (req, res) => {
  const club = await prisma.club.findUnique({ where: { id: req.params.id } });
  if (!club) {
    res.status(404);
    throw new Error("Club not found");
  }

  const { clubName, managerFirstName, managerLastName, managerEmail, managerPhone, managerShare, adminShare, managerPassword } = req.body;

  // `undefined`/empty keeps the stored value; 0 is a real value.
  const given = (v) => v !== undefined && v !== null && v !== '';
  const nextShares = parseHouseShares(
    given(managerShare) ? managerShare : club.managerShare,
    given(adminShare) ? adminShare : club.adminShare,
  );

  let manager = null;
  if (managerEmail) {
    manager = await prisma.user.findUnique({ where: { email: managerEmail } });
  }

  if (!manager && managerEmail) {
    console.log("Manager not found, creating a new user...");
    // A new manager gets the password the admin chose. There is no fallback:
    // a shared default password would let anyone sign in as that manager.
    if (typeof managerPassword !== 'string' || managerPassword.length < 6) {
      res.status(400);
      throw new Error('This email is not an existing user. Enter a password (at least 6 characters) for the new manager.');
    }
    const hashedPassword = await bcrypt.hash(managerPassword, 10);
    const managerUserId = require('crypto').randomUUID();
    manager = await prisma.user.create({
      data: {
        id: managerUserId,
        firstName: managerFirstName || '',
        lastName: managerLastName || '',
        email: managerEmail,
        phoneNumber: managerPhone || '',
        password: hashedPassword,
        userType: "Manager",
      }
    });
  }

  const updatedClub = await prisma.club.update({
    where: { id: req.params.id },
    data: {
      clubName: clubName || club.clubName,
      managerFirstName: manager ? manager.firstName : club.managerFirstName,
      managerLastName: manager ? manager.lastName : club.managerLastName,
      managerEmail: manager ? manager.email : club.managerEmail,
      managerPhone: manager ? manager.phoneNumber : club.managerPhone,
      managerShare: nextShares.managerShare,
      adminShare: nextShares.adminShare,
      user: manager ? manager.id : club.user,
    }
  });

  res.json({ message: "Club updated successfully!", updatedClub: { ...updatedClub, _id: updatedClub.id } });
});

// @desc    Delete a club
// @route   DELETE /api/clubs/:id
// @access  Private/Admin
const deleteClub = asyncHandler(async (req, res) => {
  const clubId = req.params.id;

  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club) {
    res.status(404);
    throw new Error("Club not found");
  }

  // A club can't be deleted while other rows still reference it (the DB
  // enforces this as a foreign-key restriction). Check first and return a
  // clear message instead of letting Prisma throw an opaque 500.
  const [matchCount, memberCount] = await Promise.all([
    prisma.match.count({ where: { club: clubId } }),
    prisma.user.count({ where: { memberOf: clubId } }),
  ]);

  if (matchCount > 0 || memberCount > 0) {
    const parts = [];
    if (matchCount > 0) parts.push(`${matchCount} match${matchCount === 1 ? "" : "es"}`);
    if (memberCount > 0) parts.push(`${memberCount} member${memberCount === 1 ? "" : "s"}`);
    res.status(409);
    throw new Error(`Cannot delete "${club.clubName}" while it still has ${parts.join(" and ")}. Remove them first, then delete the club.`);
  }

  await prisma.club.delete({ where: { id: clubId } });
  res.json({ message: "Club deleted successfully" });
});

module.exports = { addClub, getClubs, getClubById, updateClub, deleteClub };
