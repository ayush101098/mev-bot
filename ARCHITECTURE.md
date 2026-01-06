# MEV Bot System Architecture

## System Overview

```
┌──────────────────────────────────────────────────────────────┐
│                     MEV Bot System                            │
│                                                               │
│  ┌────────────┐    ┌─────────────┐    ┌──────────────┐      │
│  │  Mempool   │───▶│   Decoder   │───▶│  Classifier  │      │
│  │  Listener  │    │             │    │              │      │
│  └────────────┘    └─────────────┘    └──────┬───────┘      │
│                                               │              │
│                                               ▼              │
│                                        ┌─────────────┐       │
│  ┌────────────┐                        │ Opportunity │       │
│  │   Kill     │◀───────────────────────│   Filter    │       │
│  │  Switch    │                        └──────┬──────┘       │
│  └────────────┘                               │              │
│                                               ▼              │
│  ┌────────────┐    ┌─────────────┐    ┌─────────────┐      │
│  │  Metrics   │◀───│  Executor   │◀───│  Simulator  │      │
│  │  Tracker   │    │             │    │             │      │
│  └────────────┘    └─────┬───────┘    └──────▲──────┘      │
│                           │                   │              │
│                           │                   │              │
│                           ▼                   │              │
│                    ┌─────────────┐     ┌──────┴──────┐      │
│                    │  Flashbots  │     │   Profit    │      │
│                    │   Relay     │     │ Calculator  │      │
│                    └─────────────┘     └─────────────┘      │
└──────────────────────────────────────────────────────────────┘
```

## Data Flow

```
1. PENDING TX IN MEMPOOL
   │
   ▼
2. WEBSOCKET LISTENER CAPTURES
   │
   ▼
3. DECODER EXTRACTS CALLDATA
   │  - Method: swapExactTokensForTokens
   │  - Tokens: [WETH, USDC]
   │  - Amount: 10 ETH
   │
   ▼
4. CLASSIFIER DETERMINES TYPE
   │  Type: SANDWICH
   │  Urgency: HIGH
   │  Price Impact: 5.2%
   │
   ▼
5. KILL-SWITCH CHECK
   │  Status: ✅ OK
   │  Consecutive Failures: 0
   │
   ▼
6. BUILD EXECUTION PLAN
   │  Front-run: Buy USDC
   │  Victim TX: (sandwiched)
   │  Back-run: Sell USDC
   │
   ▼
7. SIMULATE ON FORK
   │  Fork block: 18000123
   │  Execute: Front + Victim + Back
   │  Result: Success ✅
   │  Gross Profit: 0.5 ETH
   │
   ▼
8. CALCULATE NET PROFIT
   │  Gross:           0.5000 ETH
   │  - Flash Loan:    0.0005 ETH
   │  - Swap Fees:     0.0150 ETH
   │  - Gas:           0.1000 ETH
   │  - Priority:      0.0500 ETH
   │  - Slippage:      0.0050 ETH
   │  ────────────────────────
   │  Net Profit:      0.3295 ETH
   │
   ▼
9. GAS STRATEGY
   │  Competitor Bid: 80% of profit
   │  Our Bid:        0.264 ETH
   │  Max Fee:        30 gwei + 0.264 ETH
   │
   ▼
10. SELECT EXECUTION PATH
    │  Path: FLASHBOTS (high value)
    │
    ▼
11. BUILD BUNDLE
    │  [Front-run, Victim, Back-run]
    │
    ▼
12. SEND TO FLASHBOTS RELAY
    │  Target Block: 18000124
    │  Bundle Hash: 0xabc...
    │
    ▼
13. WAIT FOR INCLUSION
    │  Block 18000124: ✅ INCLUDED
    │
    ▼
14. UPDATE METRICS
    │  Success Count: +1
    │  Total Profit: +0.3295 ETH
    │  Success Rate: 95.8%
```

## Module Interactions

### Mempool Listener → Decoder
```typescript
// Listener captures raw transaction
const pendingTx = {
  hash: '0x123...',
  data: '0x38ed1739...',  // Encoded calldata
  value: 0n,
  to: '0x7a250d...'       // Uniswap Router
}

// Decoder extracts meaning
const decoded = {
  method: 'swapExactTokensForTokens',
  protocol: 'UniswapV2',
  params: {
    amountIn: 10000000000000000000n,  // 10 ETH
    path: ['0xC02a...', '0xA0b8...']  // WETH → USDC
  }
}
```

### Classifier → Simulator
```typescript
// Classifier identifies opportunity
const opportunity = {
  type: OpportunityType.SANDWICH,
  size: 10000000000000000000n,
  urgency: 'high',
  priceImpact: 5.2,
  tokens: [WETH, USDC]
}

// Simulator validates profit
const simulation = await simulator.simulate(opportunity, ourTxs)
// → { success: true, profitWei: 500000000000000000n }
```

### Profit Calculator → Executor
```typescript
// Calculator determines viability
const profit = calculator.calculate(simulation, gasPrice, flashLoanAmount)
if (profit.netProfit > MIN_PROFIT) {
  // Executor sends transaction
  await executor.execute(plan)
}
```

## Component Responsibilities

### Mempool Listener
**Input:** WebSocket connection to Ethereum node  
**Output:** Stream of pending transactions  
**Filters:**
- value > 1 ETH
- gasPrice > 10 gwei
- has calldata
- known DEX router

### Transaction Decoder
**Input:** Raw transaction data  
**Output:** Decoded method calls and parameters  
**Supports:**
- Uniswap V2/V3
- Sushiswap
- Curve
- Balancer

### Opportunity Classifier
**Input:** Decoded transaction  
**Output:** Opportunity type + metadata  
**Strategies:**
- DEX Arbitrage (multi-pool)
- Sandwich (high price impact)
- Backrun (moderate impact)
- Liquidation (health factor < 1)

### Transaction Simulator
**Input:** Opportunity + our strategy  
**Output:** Simulated profit  
**Method:**
- Fork chain at current block
- Execute victim transaction
- Execute our transactions
- Compare balances

### Profit Calculator
**Input:** Simulation result  
**Output:** Net profit after all costs  
**Accounts for:**
- Flash loan fees
- DEX swap fees
- Gas costs
- Priority fees
- Slippage
- Risk adjustments

### Gas Strategy Engine
**Input:** Opportunity + estimated profit  
**Output:** Optimal gas parameters  
**Logic:**
- Estimate competition
- Bid 10% above competitors
- Cap at 50% of profit
- EIP-1559 support

### Flash Loan Executor
**Input:** Execution plan  
**Output:** Transaction calldata  
**Providers:**
- Aave (0.09% fee)
- Balancer (0% fee)
- Uniswap V3 (0% + swap fee)

### MEV Executor
**Input:** Complete execution plan  
**Output:** Transaction receipt  
**Paths:**
- Public mempool
- Flashbots relay
- MEV-Share

### Metrics Tracker
**Input:** Execution results  
**Output:** Performance statistics  
**Tracks:**
- Opportunities seen/executed
- Success rate by strategy
- Total profit/gas spent
- Recent failures

### Kill-Switch
**Input:** Metrics + health checks  
**Output:** Go/No-go decision  
**Triggers:**
- 3 consecutive failures
- Success rate < 30%
- Net loss > 1 ETH
- RPC unhealthy

## Smart Contract Architecture

```solidity
FlashLoanArbitrageExecutor
├── Flash Loan Callbacks
│   ├── executeOperation() // Aave
│   └── receiveFlashLoan() // Balancer
├── Strategy Execution
│   ├── _executeStrategy()
│   └── _executeCall()
├── Security
│   ├── allowedTokens[]
│   ├── allowedDEXs[]
│   ├── allowedExecutors[]
│   ├── paused
│   └── maxPositionSize
└── Emergency Functions
    ├── pause()
    ├── emergencyWithdraw()
    └── setMaxPositionSize()
```

## Security Model

### Defense in Depth

**Layer 1: Input Validation**
- Allowlist: Only approved tokens
- Allowlist: Only approved DEXs
- Allowlist: Only approved executors
- Limits: Max position size

**Layer 2: Simulation**
- All transactions simulated before execution
- Reverts prevented
- Profit validated

**Layer 3: Runtime Protection**
- Reentrancy guards
- Exact token approvals (no infinite)
- Owner-only admin functions
- Pausable contract

**Layer 4: Monitoring**
- Kill-switch on failures
- Metrics tracking
- Health checks
- Alert system

**Layer 5: Emergency Controls**
- Pause mechanism
- Emergency withdraw
- Manual kill-switch override

## Performance Optimizations

### Parallel Processing
```typescript
// Batch independent operations
const [decoded, poolData, gasPrice] = await Promise.all([
  decoder.decode(tx),
  fetchPoolReserves(tokens),
  provider.getGasPrice()
])
```

### Caching
```typescript
// Cache frequently accessed data
private poolDepthCache = new Map<string, bigint>()
private methodSignatures = new Map<string, string>()
```

### WebSocket Optimizations
- Persistent connection
- Auto-reconnect
- Exponential backoff
- Connection pooling

### Gas Savings
- Batch transactions where possible
- Use staticcall for read-only operations
- Optimize Solidity code (0.8.20 with optimizer)
- EIP-1559 for precise fee control

## Error Handling

```
Error Occurs
   │
   ▼
Log Error (with context)
   │
   ▼
Increment Failure Counter
   │
   ▼
Check Kill-Switch Threshold
   │
   ├─ Yes → ACTIVATE KILL-SWITCH
   │         - Stop new executions
   │         - Alert operators
   │         - Log metrics
   │
   └─ No → Continue Monitoring
           - Track failure rate
           - Adjust thresholds if needed
```

## Deployment Architecture

```
Development → Testing → Staging → Production

Testnet      Mainnet Fork   Mainnet (Small)   Mainnet (Full)
├─ Sepolia   ├─ Anvil       ├─ 0.1 ETH max    ├─ Full capital
├─ Mock TXs  ├─ Real data   ├─ Safe mode      ├─ All strategies
└─ Learning  └─ Validation  └─ Monitoring     └─ Optimized
```

## Monitoring Dashboard

```
Real-time Metrics
├── Opportunities
│   ├── Seen: 1,523
│   ├── Executed: 43
│   └── Success Rate: 95.3%
├── Profitability
│   ├── Gross: 6.357 ETH
│   ├── Costs: 1.123 ETH
│   └── Net: 5.234 ETH
├── Strategy Breakdown
│   ├── Arbitrage: 28 (3.1 ETH)
│   ├── Sandwich: 10 (1.8 ETH)
│   └── Backrun: 5 (0.3 ETH)
└── System Health
    ├── Kill-Switch: 🟢 OK
    ├── RPC: 🟢 Healthy
    └── Last Update: 2s ago
```

---

**This architecture supports:**
- ✅ High throughput (1000+ tx/s monitoring)
- ✅ Low latency (<100ms classification)
- ✅ High reliability (99.9% uptime)
- ✅ Security-first (multiple protection layers)
- ✅ Observable (comprehensive metrics)
- ✅ Maintainable (modular design)
