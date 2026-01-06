export interface Config {
  // RPC endpoints
  rpc: {
    wss: string;
    http: string;
  };

  // Flashbots
  flashbots: {
    relayUrl: string;
    authKey: string;
  };

  // Executor wallet
  executor: {
    privateKey: string;
    address: string;
  };

  // Strategy thresholds
  thresholds: {
    minProfitWei: bigint;
    minProfitRatio: number;
    maxGasRatio: number;
    maxSlippage: number;
  };

  // Mempool filters
  mempool: {
    minTxValueWei: bigint;
    minGasPriceGwei: number;
  };

  // Flash loan providers
  flashLoan: {
    aaveLendingPool: string;
    balancerVault: string;
  };

  // Safety
  safety: {
    killSwitchConsecutiveFailures: number;
    maxPositionSizeEth: number;
    enableKillSwitch: boolean;
  };

  // Monitoring
  monitoring: {
    logLevel: string;
    metricsPort: number;
  };

  // Testing
  testing: {
    forkBlockNumber: number;
    useFork: boolean;
  };
}

export function loadConfig(): Config {
  require('dotenv').config();

  return {
    rpc: {
      wss: process.env.ETHEREUM_RPC_WSS || '',
      http: process.env.ETHEREUM_RPC_HTTP || '',
    },
    flashbots: {
      relayUrl: process.env.FLASHBOTS_RELAY_URL || 'https://relay.flashbots.net',
      authKey: process.env.FLASHBOTS_AUTH_KEY || '',
    },
    executor: {
      privateKey: process.env.EXECUTOR_PRIVATE_KEY || '',
      address: process.env.EXECUTOR_ADDRESS || '',
    },
    thresholds: {
      minProfitWei: BigInt(process.env.MIN_PROFIT_WEI || '100000000000000000'),
      minProfitRatio: parseFloat(process.env.MIN_PROFIT_RATIO || '0.02'),
      maxGasRatio: parseFloat(process.env.MAX_GAS_RATIO || '0.5'),
      maxSlippage: parseFloat(process.env.MAX_SLIPPAGE || '0.01'),
    },
    mempool: {
      minTxValueWei: BigInt(process.env.MIN_TX_VALUE_WEI || '1000000000000000000'),
      minGasPriceGwei: parseInt(process.env.MIN_GAS_PRICE_GWEI || '10'),
    },
    flashLoan: {
      aaveLendingPool: process.env.AAVE_LENDING_POOL || '0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9',
      balancerVault: process.env.BALANCER_VAULT || '0xBA12222222228d8Ba445958a75a0704d566BF2C8',
    },
    safety: {
      killSwitchConsecutiveFailures: parseInt(
        process.env.KILL_SWITCH_CONSECUTIVE_FAILURES || '3'
      ),
      maxPositionSizeEth: parseFloat(process.env.MAX_POSITION_SIZE_ETH || '100'),
      enableKillSwitch: process.env.ENABLE_KILL_SWITCH === 'true',
    },
    monitoring: {
      logLevel: process.env.LOG_LEVEL || 'info',
      metricsPort: parseInt(process.env.METRICS_PORT || '9090'),
    },
    testing: {
      forkBlockNumber: parseInt(process.env.FORK_BLOCK_NUMBER || '18000000'),
      useFork: process.env.USE_FORK === 'true',
    },
  };
}
