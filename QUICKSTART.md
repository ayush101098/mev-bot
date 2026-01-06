# 🚀 MEV Bot Quick Start Guide

## What You Just Built

A production-ready, modular MEV (Maximal Extractable Value) bot system with:

### ✅ Core Features
- **Mempool Listener** - Real-time pending transaction monitoring
- **Opportunity Classifier** - AI-powered MEV strategy detection
- **Transaction Simulator** - Risk-free profit validation
- **Profit Calculator** - All-inclusive fee accounting
- **Execution Engine** - Multi-path execution (Flashbots/public)
- **Flash Loan Integration** - Aave, Balancer, Uniswap V3
- **Kill-Switch** - Automatic safety mechanisms
- **Metrics Dashboard** - Live performance tracking

### 📁 Project Structure

```
mev-bot/
├── src/
│   ├── mempool/          # Transaction listening & decoding
│   ├── classifier/       # MEV opportunity detection
│   ├── simulator/        # On-chain simulation
│   ├── profit/           # Profit calculation
│   ├── execution/        # Flash loans & execution
│   ├── monitoring/       # Metrics & kill-switch
│   ├── bot.ts            # Main orchestrator
│   └── index.ts          # Entry point
├── contracts/
│   ├── src/              # Solidity smart contracts
│   ├── test/             # Foundry tests
│   └── foundry.toml      # Foundry config
├── package.json
├── tsconfig.json
└── README.md             # Full documentation
```

## 🏃 Getting Started

### Step 1: Configure Environment

```bash
cd "/Users/ayushmishra/mev bots/mev-bot"
cp .env.example .env
```

**Edit `.env` and add:**
```bash
# Required
ETHEREUM_RPC_WSS=wss://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY
ETHEREUM_RPC_HTTP=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY
EXECUTOR_PRIVATE_KEY=your_wallet_private_key
EXECUTOR_ADDRESS=your_wallet_address

# Optional (has defaults)
MIN_PROFIT_WEI=100000000000000000  # 0.1 ETH
FLASHBOTS_AUTH_KEY=your_flashbots_key
```

### Step 2: Compile Smart Contracts

```bash
cd contracts
forge build
forge test  # Run tests
cd ..
```

### Step 3: Run the Bot

**Development Mode:**
```bash
npm run dev
```

**Production Mode:**
```bash
npm run build
npm start
```

**With Live Monitoring:**
```bash
npm run monitor
```

## 🎯 What the Bot Does

### 1. Listens to Mempool
Monitors pending transactions via WebSocket for:
- Large DEX swaps
- Liquidation opportunities  
- Arbitrage setups

### 2. Classifies Opportunities
Categorizes into:
- **DEX Arbitrage** - Price differences across exchanges
- **Sandwich Attacks** - Front-run + back-run large swaps
- **Backrun** - Exploit price impact after trades
- **Liquidations** - Undercollateralized positions

### 3. Simulates Profit
Forks chain state and tests execution:
- Validates profitability
- Calculates all fees
- Prevents failed transactions

### 4. Executes Strategy
Routes through optimal path:
- **Public Mempool** - Low competition ops
- **Flashbots** - Private, MEV-protected
- **Bundles** - Sandwich attacks

### 5. Monitors Performance
Tracks in real-time:
- Success rate
- Net profit
- Strategy breakdown
- Kill-switch status

## 📊 Example Output

```
╔════════════════════════════════════════╗
║       MEV BOT LIVE METRICS             ║
╚════════════════════════════════════════╝

⚡ Kill Switch: 🟢 OK
📊 Opportunities Seen: 1523
🎯 Opportunities Executed: 43
✅ Successful: 41
❌ Failed: 2
📈 Success Rate: 95.35%
💰 Total Profit: 5.234 ETH
⛽ Total Gas Spent: 1.123 ETH

📊 Strategy Breakdown:
  DEX_ARBITRAGE:
    Count: 28
    Success: 96.4%
    Profit: 3.1 ETH
  SANDWICH:
    Count: 10
    Success: 90.0%
    Profit: 1.8 ETH
```

## ⚠️ Important Safety Features

### Built-in Protections
✅ **Kill-Switch** - Auto-stops after 3 consecutive failures  
✅ **Simulation** - Never executes without testing first  
✅ **Profit Validation** - Only runs if net profit > threshold  
✅ **Gas Limits** - Never bids more than 50% of profit  
✅ **Allowlists** - Smart contracts restricted to approved tokens/DEXs  

### Manual Controls
```typescript
// Check status
bot.getKillSwitchStatus()

// View metrics
bot.getMetrics()

// Emergency stop
Ctrl+C (graceful shutdown)
```

## 🧪 Testing

### Test on Testnet First!

```bash
# Update .env
ETHEREUM_RPC_WSS=wss://sepolia.infura.io/ws/v3/YOUR_KEY
ETHEREUM_RPC_HTTP=https://sepolia.infura.io/v3/YOUR_KEY

# Run
npm run dev
```

### Simulate Historical Blocks

```bash
npm run simulate
```

### Run Contract Tests

```bash
cd contracts
forge test
forge test --gas-report
```

## 💡 Profit Calculation Example

```
Opportunity: Buy USDC on Uniswap, sell on Sushiswap
Amount: 10,000 USDC

Gross Profit:        $200.00
- Flash Loan Fee:    -$9.00   (0.09%)
- Swap Fees:         -$60.00  (0.3% × 2)
- Gas Cost:          -$50.00
- Priority Fee:      -$20.00
- Slippage Buffer:   -$10.00
─────────────────────────────
Net Profit:          $51.00

Risk Adjustments:
- Reorg Penalty:     -$2.55   (5%)
- Failure Penalty:   -$1.02   (2%)
- Gas Volatility:    -$5.00   (10%)
─────────────────────────────
Expected Value:      $42.43
```

## 🎓 Learning Resources

### Understand the Code
1. Start with [src/bot.ts](src/bot.ts) - Main orchestrator
2. Read [src/mempool/listener.ts](src/mempool/listener.ts) - How we monitor
3. Check [src/classifier/opportunity.ts](src/classifier/opportunity.ts) - Detection logic
4. Study [contracts/src/FlashLoanArbitrageExecutor.sol](contracts/src/FlashLoanArbitrageExecutor.sol) - Smart contract

### External Resources
- [Flashbots Docs](https://docs.flashbots.net/)
- [MEV Explore](https://explore.flashbots.net/)
- [Uniswap V2 Whitepaper](https://uniswap.org/whitepaper.pdf)
- [Flash Loans Explained](https://docs.aave.com/developers/guides/flash-loans)

## 🐛 Troubleshooting

### Bot Doesn't Start
- Check RPC endpoints are valid
- Ensure private key is correct
- Verify you have ETH for gas

### No Opportunities Found
- Lower `MIN_PROFIT_WEI` in .env
- Check mempool filters aren't too strict
- Network might be less active

### Transactions Failing
- Kill-switch may be active (check logs)
- Increase gas limits
- Competition is high (use Flashbots)

## 🚀 Next Steps

### For Learning
1. Run on testnet with mock strategies
2. Analyze historical MEV opportunities
3. Study successful MEV transactions on [explore.flashbots.net](https://explore.flashbots.net)

### For Production
1. Deploy contracts to mainnet
2. Fund executor wallet with ETH
3. Get Flashbots authentication key
4. Start with conservative settings
5. Monitor closely for first 24hrs

### Improvements
- Add more DEX protocols (Curve, Balancer V3)
- Implement JIT (Just-in-Time) liquidity
- Multi-chain support (Arbitrum, Optimism)
- Machine learning for opportunity prediction

## ⚖️ Ethical Considerations

- **Sandwich attacks** can harm retail traders
- **Arbitrage** generally benefits markets
- **Liquidations** protect lending protocols
- Always consider impact on ecosystem

## 📞 Support

- Review [README.md](README.md) for full documentation
- Check code comments for implementation details
- Modify strategies in [src/classifier/opportunity.ts](src/classifier/opportunity.ts)

---

**Built with ❤️ for educational purposes**

**Remember:** Always test thoroughly before mainnet deployment. MEV is highly competitive - start small and learn continuously.
