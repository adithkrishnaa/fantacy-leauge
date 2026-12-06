// Payout edge cases for the embedded backend: an unclaimed prize tier, a 0%
// tier, and referral sign-ups joining the referrer's club.
//
// DESTRUCTIVE like embedded_backend_flow_test.dart: it truncates every table,
// so it only runs against a local throwaway database (see that file for how
// to start one) and is skipped otherwise:
//
//   flutter test test/embedded_backend_payout_edge_test.dart \
//     --dart-define=DATABASE_URL=postgresql://postgres:test@localhost:55432/postgres?sslmode=disable
import 'package:fantasy_league/backend/db.dart';
import 'package:fantasy_league/backend/local_backend.dart';
import 'package:fantasy_league/config/api_config.dart';
import 'package:flutter_test/flutter_test.dart';

/// `bcryptjs.hashSync('webpass123', 10)`, as the Node backend would store it.
const _nodeHash = r'$2b$10$Rme4UwUf9c7pdZkHruVzs.vUDdSosMPiL1n1wS1oCK4OtiuIf0Fuy';

bool get _isLocalDb {
  final host = Uri.tryParse(ApiConfig.databaseUrl)?.host;
  return host == 'localhost' || host == '127.0.0.1';
}

void main() {
  final api = LocalBackend.instance;

  Future<dynamic> call(String method, String path, String? token, [Map<String, dynamic>? body]) =>
      api.handle(method, path, body: body, token: token);

  Future<double> credits(String id) async =>
      (await Db.pool.row('SELECT credits FROM "User" WHERE id = @id', {'id': id}))!['credits'] as double;

  setUpAll(() async {
    if (!_isLocalDb) return;
    await Db.pool.execute(
      'TRUNCATE "Winners", "Bet", "Transaction", "Group", "Result", "Match", "Club", "User" CASCADE',
    );
  });

  test('unclaimed and 0% tiers, referral club', () async {
    const adminId = 'admin-edge';
    await Db.pool.exec(
      'INSERT INTO "User" (id, "firstName", "lastName", "phoneNumber", password, "userType", "createdAt") '
      'VALUES (@id, \'Ada\', \'Admin\', \'9000000000\', @pw, \'Admin\', now())',
      {'id': adminId, 'pw': _nodeHash},
    );
    final admin = (await call('POST', '/users/login', null,
        {'phoneNumber': '9000000000', 'password': 'webpass123'}) as Map)['token'] as String;

    final clubRes = await call('POST', '/clubs', admin, {
      'clubName': 'Tigers', 'managerFirstName': 'Mani', 'managerLastName': 'K',
      'managerEmail': 'mani@example.com', 'countryCode': '+91', 'managerPhone': '9333333333',
      'managerShare': 40, 'adminShare': 60, 'managerPassword': 'manipw',
    }) as Map;
    final clubId = (clubRes['club'] as Map)['_id'] as String;
    final mLogin = await call('POST', '/users/login', null, {'phoneNumber': '9333333333', 'password': 'manipw'}) as Map;
    final m = mLogin['token'] as String;
    final mId = mLogin['_id'] as String;

    final tokens = <String, String>{};
    final ids = <String, String>{};
    for (final (name, phone) in [('Asha', '9111111111'), ('Ravi', '9222222222'), ('Meena', '9444444444')]) {
      await call('POST', '/users/register-member', m, {'firstName': name, 'phoneNumber': phone, 'password': 'pw'});
      final s = await call('POST', '/users/login', null, {'phoneNumber': phone, 'password': 'pw'}) as Map;
      tokens[name] = s['token'] as String;
      ids[name] = s['_id'] as String;
      await call('PUT', '/users/add-credit/${ids[name]}', m, {'creditAmount': 1000});
    }

    // --- referral sign-up joins the referrer's club ----------------------
    final code = (await call('GET', '/users/referral-stats', tokens['Asha']) as Map)['referralCode'];
    final kiran = await call('POST', '/users/register', null, {
      'firstName': 'Kiran', 'phoneNumber': '9555555555', 'password': 'pw', 'referralCode': code,
    }) as Map;
    final kiranProfile = await call('GET', '/users/profile', kiran['token'] as String) as Map;
    expect((kiranProfile['memberOf'] as Map?)?['clubName'], 'Tigers', reason: 'referral joins referrer club');
    expect((await call('GET', '/matches/club/$clubId', kiran['token'] as String) as List), isEmpty);
    final lone = await call('POST', '/users/register', null,
        {'firstName': 'Lone', 'phoneNumber': '9666666666', 'password': 'pw'}) as Map;
    expect((await call('GET', '/users/profile', lone['token'] as String) as Map)['memberOf'], isNull);

    // --- match with an unclaimed tier and a 0% tier ----------------------
    final matchRes = await call('POST', '/matches', m, {
      'team1': 'CSK', 'team2': 'MI',
      'dateTime': DateTime.now().add(const Duration(days: 1)).toUtc().toIso8601String(),
      'status': 'Active',
    }) as Map;
    final matchId = ((matchRes['data'] as Map)['match'] as Map)['_id'] as String;
    Future<String> group(int s1, int s2, int s3) async => (await call('POST', '/groups', m, {
          'matchId': matchId, 'betType': 'Multi Better', 'betAmount': 50, 'minimumIncrement': 50,
          'winnerShare1': s1, 'winnerShare2': s2, 'winnerShare3': s3, 'status': 'Active',
        }) as Map)['_id'] as String;
    final unclaimed = await group(50, 30, 20);
    final zero = await group(70, 30, 0);

    Future<void> bet(String who, String g, String c) =>
        call('POST', '/bets', tokens[who], {'betAmount': 50, 'matchId': matchId, 'groupId': g, 'combination': c});
    // Two distinct scores in `unclaimed`: 127 (51) twice, FGA (5).
    await bet('Asha', unclaimed, '127');
    await bet('Ravi', unclaimed, '127');
    await bet('Meena', unclaimed, 'FGA');
    // Three distinct scores in `zero`: 124 (59), 356 (25), BCD (9).
    await bet('Asha', zero, '124');
    await bet('Ravi', zero, '356');
    await bet('Meena', zero, 'BCD');

    await call('POST', '/results', m, {
      'matchId': matchId,
      'team1Scores': [30, 20, 10, 9, 8, 7, 1],
      'team2Scores': [5, 4, 3, 2, 1, 0, 0],
    });

    final before = {for (final n in ids.keys) n: await credits(ids[n]!)};
    final adminBefore = await credits(adminId);
    final mBefore = await credits(mId);
    await call('POST', '/matches/$matchId/approve-credits', m);

    // unclaimed (pot 150): 1st 75 split 37.5/37.5, 2nd 45, 3rd unclaimed -> house 30.
    // zero (pot 150): 1st 105, 2nd 45, 3rd 0% -> house 0.
    expect(await credits(ids['Asha']!) - before['Asha']!, closeTo(37.5 + 105, 1e-9));
    expect(await credits(ids['Ravi']!) - before['Ravi']!, closeTo(37.5 + 45, 1e-9));
    expect(await credits(ids['Meena']!) - before['Meena']!, closeTo(45, 1e-9));
    expect(await credits(adminId) - adminBefore, closeTo(18, 1e-9), reason: 'house 30 x 60%');
    expect(await credits(mId) - mBefore, closeTo(12, 1e-9), reason: 'house 30 x 40%');

    final meenaBets = await call('GET', '/bets/my-bets', tokens['Meena']) as List;
    final byCombo = {for (final b in meenaBets) b['combination']: b['result']};
    expect(byCombo, {'FGA': 'Win', 'BCD': 'Loss'}, reason: '0% placement is a Loss');

    final winnings = await call('GET', '/winners/my-winnings', tokens['Meena']) as List;
    final entries = [
      for (final w in winnings)
        for (final k in ['firstWinners', 'secondWinners', 'thirdWinners']) ...(w[k] as List),
    ].where((e) => e['user'] == ids['Meena']);
    expect(entries.map((e) => (e['amountWon'] as num).toDouble()).toList()..sort(), [0.0, 45.0]);
  }, skip: _isLocalDb ? false : 'needs a local throwaway DATABASE_URL');
}
