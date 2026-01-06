# MEV Bot System

A modular, production-ready MEV (Maximal Extractable Value) bot system for Ethereum with support for flash loans, arbitrage, and sandwich attacks.

## 🏗️ Architecture

```
┌─────────────────┐
│ Mempool Listener│
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ TX Decoder      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Opportunity     │
│ Classifier      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Simulator       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Profit & Risk   │
│ Calculator      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Execution       │
│ Engine          │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Monitoring &    │
│ Kill-Switch     │
└─────────────────┘
```

## 📦 Modules

### 1. **Mempool Listener**
- WebSocket-based pending transaction monitoring
- Filters by value, gas price, and method signatures
- Auto-reconnect with exponential backoff

### 2. **Transaction Decoder**
- Decodes calldata for major DEX protocols (Uniswap V2/V3, Sushiswap, Curve, Balancer)
- Identifies economic transactions
- Extracts tokens, amounts, and swap paths

### 3. **Opportunity Classifier**
- Categorizes MEV opportunities:
  - DEX Arbitrage
  - Sandwich Attacks
  - Backrun Opportunities
  - Liquidations
- Calculates urgency and price impact

### 4. **Transaction Simulator**
- Forks chain state for risk-free simulation
- Validates profitability before execution
- Prevents failed transactions

### 5. **Profit & Risk Engine**
- Calculates net profit after all fees:
  - Flash loan fees (0-0.09%)
  - Swap fees (~0.3% per hop)
  - Gas costs
  - Priority fees
  - Slippage buffer
- Risk-adjusted expected value calculation

### 6. **Execution Engine**
- Multi-path execution:
  - Public mempool (low competition)
  - Flashbots (private, MEV-aware)
  - Bundle execution (sandwich attacks)
- Flash loan integration (Aave, Balancer, Uniswap V3)
- Adaptive gas bidding

### 7. **Monitoring & Kill-Switch**
- Real-time metrics tracking
- Automatic shutdown on:
  - Consecutive failures (default: 3)
  - Success rate drop (<30%)
  - Negative PnL (>1 ETH loss)
  - RPC health issues

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- Foundry (for smart contracts)
- Ethereum RPC endpoint (Alchemy, Infura, etc.)
- Wallet with ETH for gas

### Installation

```bash
# Clone and install dependencies
cd mev-bot
npm install

# Install Foundry dependencies
cd contracts
forge install OpenZeppelin/openzeppelin-contracts
cd ..

# Configure environment
cp .env.example .env
# Edit .env with your configuration
```

### Configuration

Edit `.env`:

```bash
# RPC endpoints
ETHEREUM_RPC_WSS=wss://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY
ETHEREUM_RPC_HTTP=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY

# Flashbots
FLASHBOTS_AUTH_KEY=YOUR_PRIVATE_KEY

# Execution wallet
EXECUTOR_PRIVATE_KEY=YOUR_EXECUTOR_PRIVATE_KEY
EXECUTOR_ADDRESS=YOUR_EXECUTOR_ADDRESS

# Thresholds
MIN_PROFIT_WEI=100000000000000000  # 0.1 ETH
MIN_PROFIT_RATIO=0.02  # 2%
MAX_GAS_RATIO=0.5  # 50%
```

### Deploy Contracts

```bash
cd contracts

# Compile
forge build

# Deploy to mainnet
forge script script/Deploy.s.sol --rpc-url $ETHEREUM_RPC_HTTP --broadcast

# Run tests
forge test
```

### Run the Bot

```bash
# Development mode
npm run dev

# Production mode
npm run build
npm start

# With monitoring
npm run monitor
```

## 📊 Data Flow

```
Pending TX
  ↓
Decode (Extract method, tokens, amounts)
  ↓
Classify (Determine MEV type)
  ↓
Simulate (Fork chain, test execution)
  ↓
Calculate Profit (All fees included)
  ↓
Build Gas Strategy (Competitive bidding)
  ↓
Execute (Public/Flashbots/Bundle)
  ↓
Monitor (Track success, update metrics)
```

## 🔒 Security Features

### Smart Contract Level
- ✅ Reentrancy guards on all external functions
- ✅ Token/DEX allowlists (no arbitrary calls)
- ✅ Exact token approvals (no infinite approvals)
- ✅ Owner-only admin functions
- ✅ Emergency pause mechanism
- ✅ Position size limits
- ✅ Time-locked upgrades (optional)

### Bot Level
- ✅ Stateless core logic
- ✅ Kill-switch on failures
- ✅ RPC health monitoring
- ✅ Comprehensive error handling
- ✅ No external calls outside allowlist

## 📈 Profit Calculation

```
Net Profit = Gross Profit
           - Flash Loan Fee (0-0.09%)
           - Swap Fees (~0.3% per hop)
           - Gas Cost (gasUsed × gasPrice)
           - Priority Fee (competitive bidding)
           - Slippage Buffer (1%)

Expected Value = Net Profit
               - Reorg Penalty (5%)
               - Failure Penalty (2%)
               - Gas Volatility Buffer (10%)
```

## 🎯 Strategy Examples

### 1. DEX Arbitrage
```typescript
// Buy USDC on Uniswap, sell on Sushiswap
Token: USDC
Buy:  Uniswap V2 @ 1.001 USDC/DAI
Sell: Sushiswap @ 0.999 USDC/DAI
Profit: 0.002 DAI per USDC
```

### 2. Sandwich Attack
```typescript
// Detect large swap → front-run → victim trades → back-run
Front-run:  Buy ETH (push price up)
Victim TX:  Buys ETH (worse price)
Back-run:   Sell ETH (profit from premium)
```

### 3. Liquidation
```typescript
// Monitor Aave health factors
User: Health factor < 1.0
Execute: Liquidate position
Profit: Liquidation bonus (typically 5-10%)
```

## 🧪 Testing

```bash
# TypeScript tests
npm test
npm run test:coverage

# Solidity tests
cd contracts
forge test
forge test --gas-report

# Integration tests with mainnet fork
forge test --fork-url $ETHEREUM_RPC_HTTP
```

## 📊 Monitoring

The bot exposes metrics on port 9090 (configurable):

```typescript
{
  "opportunitiesSeen": 1523,
  "opportunitiesExecuted": 43,
  "successfulExecutions": 41,
  "failedExecutions": 2,
  "totalProfitWei": "5234000000000000000", // 5.234 ETH
  "averageSuccessRate": 0.953,
  "strategyBreakdown": {
    "DEX_ARBITRAGE": {
      "count": 28,
      "successful": 27,
      "totalProfit": "3100000000000000000",
      "averageProfit": "114814814814814814"
    }
  }
}
```

## ⚠️ Important Notes

### Legal & Ethical
- **Educational Purpose**: This bot is for learning blockchain technology
- **Sandwich Attacks**: Controversial - can harm retail traders
- **Arbitrage & Liquidations**: Generally beneficial to markets
- **Comply with Laws**: Understand local regulations before deploying

### Economic Reality
- **High Competition**: MEV bots compete at microsecond level
- **MEV Bots Dominate**: Institutional bots have advantages:
  - Direct block builder access
  - Co-location with validators
  - Better capital efficiency
- **Gas Costs**: Ethereum L1 can make strategies unprofitable
- **Success Rate**: Real-world success varies 10-30%

### Recommendations
1. **Start on Testnets**: Goerli, Sepolia
2. **Use Small Amounts**: Test with minimal capital
3. **Focus on L2s**: Arbitrum, Optimism have lower fees
4. **Monitor Closely**: Always watch metrics and kill-switch
5. **Be Realistic**: Most retail MEV profits are modest

## 🔧 Configuration Options

| Parameter | Default | Description |
|-----------|---------|-------------|
| `MIN_PROFIT_WEI` | 0.1 ETH | Minimum profit to execute |
| `MIN_PROFIT_RATIO` | 2% | Minimum profit/cost ratio |
| `MAX_GAS_RATIO` | 50% | Max gas as % of profit |
| `MAX_SLIPPAGE` | 1% | Slippage tolerance |
| `KILL_SWITCH_FAILURES` | 3 | Consecutive failures to trigger kill-switch |
| `MAX_POSITION_SIZE` | 100 ETH | Maximum flash loan size |

## 🛠️ Development

```bash
# Lint code
npm run lint

# Format code
npm run format

# Build
npm run build

# Run in dev mode with hot reload
npm run dev

# Simulate on historical blocks
npm run simulate
```

## 📚 Resources

- [Flashbots Documentation](https://docs.flashbots.net/)
- [MEV Explore](https://explore.flashbots.net/)
- [Uniswap V2 Docs](https://docs.uniswap.org/protocol/V2/introduction)
- [Aave Flash Loans](https://docs.aave.com/developers/guides/flash-loans)

## 🤝 Contributing

This is an educational project. Contributions welcome:

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Submit a pull request

## ⚖️ License

MIT License - See LICENSE file

## ⚠️ Disclaimer

**USE AT YOUR OWN RISK**

This software is provided as-is for educational purposes. The authors are not responsible for:
- Financial losses
- Failed transactions
- Gas costs
- Smart contract bugs
- Market risks
- Legal issues

Always test thoroughly and understand the risks before deploying to mainnet.

---

**Built with ❤️ for the Ethereum community**
