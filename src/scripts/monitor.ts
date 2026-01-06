import { MEVBot } from '../bot';
import { logger } from '../utils/logger';

/**
 * Monitoring script - displays live metrics
 */
async function monitor() {
  const bot = new MEVBot();

  logger.info('📊 MEV Bot Monitor - Starting...');

  // Display metrics every 10 seconds
  setInterval(() => {
    const metrics = bot.getMetrics();
    const killSwitch = bot.getKillSwitchStatus();

    console.clear();
    console.log('╔════════════════════════════════════════╗');
    console.log('║       MEV BOT LIVE METRICS             ║');
    console.log('╚════════════════════════════════════════╝\n');

    console.log(`⚡ Kill Switch: ${killSwitch.active ? '🔴 ACTIVE' : '🟢 OK'}`);
    console.log(`📊 Opportunities Seen: ${metrics.opportunitiesSeen}`);
    console.log(`🎯 Opportunities Executed: ${metrics.opportunitiesExecuted}`);
    console.log(`✅ Successful: ${metrics.successfulExecutions}`);
    console.log(`❌ Failed: ${metrics.failedExecutions}`);
    console.log(`📈 Success Rate: ${(metrics.averageSuccessRate * 100).toFixed(2)}%`);
    console.log(
      `💰 Total Profit: ${Number(metrics.totalProfitWei) / 1e18} ETH`
    );
    console.log(
      `⛽ Total Gas Spent: ${Number(metrics.totalGasSpent) / 1e18} ETH`
    );

    console.log('\n📊 Strategy Breakdown:');
    for (const [type, strategyMetrics] of metrics.strategyBreakdown.entries()) {
      const successRate =
        strategyMetrics.count > 0
          ? (strategyMetrics.successful / strategyMetrics.count) * 100
          : 0;

      console.log(`  ${type}:`);
      console.log(`    Count: ${strategyMetrics.count}`);
      console.log(`    Success: ${successRate.toFixed(1)}%`);
      console.log(
        `    Profit: ${Number(strategyMetrics.totalProfit) / 1e18} ETH`
      );
    }

    console.log(`\n🔄 Last updated: ${new Date().toLocaleTimeString()}`);
  }, 10000);

  // Start bot
  await bot.start();

  // Handle shutdown
  process.on('SIGINT', async () => {
    logger.info('Shutting down monitor...');
    await bot.stop();
    process.exit(0);
  });
}

monitor().catch((error) => {
  logger.error({ error }, 'Monitor failed');
  process.exit(1);
});
