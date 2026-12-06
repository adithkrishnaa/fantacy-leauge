import 'package:fantasy_league/backend/core.dart';
import 'package:fantasy_league/backend/handlers/matches.dart' show houseRemainder, placedBetResult;
import 'package:fantasy_league/backend/handlers/users.dart' as users;
import 'package:fantasy_league/models/winners.dart';
import 'package:fantasy_league/services/api_client.dart';
import 'package:fantasy_league/services/betting_service.dart';
import 'package:flutter_test/flutter_test.dart';

Matcher throwsApi(Pattern message) => throwsA(
      isA<ApiException>().having((e) => e.message, 'message', contains(message)),
    );

void main() {
  group('positiveAmount', () {
    test('accepts finite positive numbers and numeric strings', () {
      expect(positiveAmount('250'), 250);
      expect(positiveAmount(12.5), 12.5);
    });

    for (final bad in ['Infinity', double.infinity, '-5', 0, '', null, 'abc', double.nan]) {
      test('rejects $bad', () {
        expect(() => positiveAmount(bad), throwsApi('valid credit amount'));
      });
    }
  });

  group('assertWinnerShares', () {
    test('allows totals up to 100, including zeros', () {
      assertWinnerShares([50, 30, 20]);
      assertWinnerShares([100, 0, 0]);
    });

    test('rejects totals over 100 and negative shares', () {
      expect(() => assertWinnerShares([60, 30, 20]), throwsApi('at most 100'));
      expect(() => assertWinnerShares([-10, 50, 20]), throwsApi('0 or more'));
    });
  });

  group('houseShares', () {
    test('allows a 0 share but not both 0', () {
      expect(houseShares('0', 100), (0.0, 100.0));
      expect(() => houseShares(0, 0), throwsApi('both be 0'));
      expect(() => houseShares(null, 10), throwsApi('required'));
    });
  });

  group('assertMatchStatusChange', () {
    test('a match with a result cannot be reopened for betting', () {
      final match = {'status': 'Ongoing', 'result': 'r1', 'prizeShareStatus': false};
      expect(() => assertMatchStatusChange(match, 'Active'), throwsApi('reopened'));
      assertMatchStatusChange(match, 'Completed');
      assertMatchStatusChange({'status': 'Inactive', 'result': null}, 'Active');
    });

    test('an announced match is final', () {
      final match = {'status': 'Announced', 'result': 'r1', 'prizeShareStatus': true};
      expect(() => assertMatchStatusChange(match, 'Ongoing'), throwsApi('distributed'));
      assertMatchStatusChange(match, 'Announced');
      expect(() => assertResultEditable(match), throwsApi('distributed'));
    });
  });

  group('embedded session tokens', () {
    test('round-trip to the user id', () {
      expect(users.userIdFromToken(users.tokenFor('user-1')), 'user-1');
    });

    test('reject forged, edited and legacy unsigned tokens', () {
      final token = users.tokenFor('member-1');
      final parts = token.split('.');
      final swapped = ['local', 'manager-1', parts[2], parts[3]].join('.');
      expect(users.userIdFromToken(swapped), isNull);
      expect(users.userIdFromToken('local.manager-1'), isNull);
      expect(users.userIdFromToken('${token}x'), isNull);
      expect(users.userIdFromToken(null), isNull);
    });

    test('reject expired tokens', () {
      final parts = users.tokenFor('user-1').split('.');
      final expired = ['local', 'user-1', '1', parts[3]].join('.');
      expect(users.userIdFromToken(expired), isNull);
    });
  });

  group('houseRemainder', () {
    test('keeps the share of a prize tier nobody won', () {
      expect(houseRemainder(100, [50, 30, 20], [1, 1, 0]), 20);
    });

    test('is the unallocated percentage when every tier has winners', () {
      expect(houseRemainder(500, [300, 150, 0], [1, 2, 1]), 50);
    });
  });

  test('WinnerEntry reads the amountWon key the backends write', () {
    final entry = WinnerEntry.fromJson({'amountWon': 125.5});
    expect(entry.amount, 125.5);
  });

  group('winningsByBet', () {
    test('maps every tier entry to its amount, including 0% tiers', () {
      final map = BettingService.winningsByBet([
        {
          'firstWinners': [{'bet': 'b1', 'amountWon': 42.5}],
          'secondWinners': [{'bet': 'b2', 'amountWon': '10'}],
          'thirdWinners': [{'bet': 'b3', 'amountWon': 0}],
        },
        {'firstWinners': null, 'secondWinners': [{'amountWon': 5}]},
      ]);
      expect(map, {'b1': 42.5, 'b2': 10.0, 'b3': 0.0});
    });
  });

  group('placedBetResult', () {
    test('a paid tier is a win, a 0% tier is a loss', () {
      expect(placedBetResult(20), 'Win');
      expect(placedBetResult(0), 'Loss');
    });
  });
}
