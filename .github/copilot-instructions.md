# MEV Bot System - Project Instructions

## Architecture Overview

This is a modular MEV (Maximal Extractable Value) bot system designed for educational and production use.

### Core Modules
1. **Mempool Listener** - WebSocket-based pending transaction monitoring
2. **Opportunity Classifier** - MEV strategy categorization
3. **Transaction Simulator** - On-chain state fork and simulation
4. **Profit & Risk Engine** - Net profit calculation with risk adjustments
5. **Execution Engine** - Multi-path execution (public/private)
6. **Monitoring & Kill-Switch** - Safety and metrics

### Technology Stack
- TypeScript/Node.js
- ethers.js v6
- Foundry (for contracts and simulation)
- Flashbots/MEV-Share integration

### Development Guidelines
- All modules must be independently testable
- Stateless core logic (state only in execution layer)
- Security-first: allowlists, exact approvals, no rug vectors
- Never execute without simulation
- Adaptive gas strategy to prevent negative PnL

### Data Flow
```
Mempool → Decoder → Classifier → Simulator → Profit Calculator → Executor → Monitor
```

### Safety Rules
- Kill switch activates on 3 consecutive failures
- No external calls outside allowlist
- Time-locked contract upgrades
- Zero negative PnL tolerance in testing
