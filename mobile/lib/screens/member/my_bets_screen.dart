import 'package:flutter/material.dart';

import '../../models/bet.dart';
import '../../services/services.dart';
import '../../widgets/common.dart';

class MyBetsScreen extends StatefulWidget {
  const MyBetsScreen({super.key});

  @override
  State<MyBetsScreen> createState() => _MyBetsScreenState();
}

class _MyBetsScreenState extends State<MyBetsScreen> {
  late Future<List<Bet>> _bets;
  Map<String, double> _winnings = const {};

  @override
  void initState() {
    super.initState();
    _bets = _load();
  }

  void _reload() => setState(() {
    _bets = _load();
  });

  /// Loads bets and, alongside, the amount won per bet. A winnings failure
  /// only hides the amounts; it doesn't block the bet list.
  Future<List<Bet>> _load() async {
    final winnings = Services.betting
        .myWinningsByBet()
        .catchError((_) => <String, double>{});
    final bets = await Services.betting.myBets();
    _winnings = await winnings;
    return bets;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My bets')),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: AsyncView<List<Bet>>(
          future: _bets,
          onRetry: _reload,
          isEmpty: (data) => data.isEmpty,
          emptyIcon: Icons.receipt_long_outlined,
          emptyTitle: 'No bets yet',
          emptyMessage: 'Bets you place will show up here.',
          builder: (context, bets) => ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            itemCount: bets.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, i) {
              final bet = bets[i];
              final won = _winnings[bet.id];
              // A placed bet in a 0% tier is saved as "Win" but paid nothing.
              final noPrize = bet.result == 'Win' && won == 0;
              final resultLabel = noPrize ? 'No prize' : bet.result;
              return Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          CombinationChips(bet.combination),
                          const Spacer(),
                          Text(
                            formatCredits(bet.betAmount),
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Icon(
                            Icons.schedule,
                            size: 14,
                            color: Theme.of(context)
                                .colorScheme
                                .onSurfaceVariant,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            formatDateTime(bet.createdAt),
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(
                                  color: Theme.of(context)
                                      .colorScheme
                                      .onSurfaceVariant,
                                ),
                          ),
                          const Spacer(),
                          if (resultLabel != null && resultLabel.isNotEmpty)
                            StatusChip(resultLabel),
                        ],
                      ),
                      if (won != null && won > 0) ...[
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            const Icon(
                              Icons.emoji_events_outlined,
                              size: 16,
                              color: Color(0xFF116A3E),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              'Won ${formatCredits(won)}',
                              style: const TextStyle(
                                color: Color(0xFF116A3E),
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
