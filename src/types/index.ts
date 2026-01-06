export interface PendingTransaction {
  hash: string;
  from: string;
  to: string | null;
  value: bigint;
  data: string;
  gasLimit: bigint;
  gasPrice: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  nonce: number;
  chainId: number;
}

export interface DecodedTransaction extends PendingTransaction {
  method: string;
  params: any;
  protocol?: string;
}

export enum OpportunityType {
  DEX_ARBITRAGE = 'DEX_ARBITRAGE',
  SANDWICH = 'SANDWICH',
  BACKRUN = 'BACKRUN',
  LIQUIDATION = 'LIQUIDATION',
  IGNORE = 'IGNORE',
}

export interface Opportunity {
  type: OpportunityType;
  tx: DecodedTransaction;
  protocols: string[];
  tokens: string[];
  size: bigint;
  urgency: 'high' | 'medium' | 'low';
  estimatedProfit?: bigint;
  metadata: Record<string, any>;
}

export interface SimulationResult {
  success: boolean;
  profitWei: bigint;
  gasUsed: bigint;
  newBalances: Map<string, bigint>;
  revertReason?: string;
}

export interface ProfitCalculation {
  grossProfit: bigint;
  flashLoanFee: bigint;
  swapFees: bigint;
  gasCost: bigint;
  priorityFee: bigint;
  slippageBuffer: bigint;
  netProfit: bigint;
  profitRatio: number;
  expectedValue: bigint; // After risk adjustments
}

export interface ExecutionPlan {
  opportunity: Opportunity;
  profit: ProfitCalculation;
  executionPath: 'public' | 'flashbots' | 'bundle';
  gasStrategy: GasStrategy;
  flashLoanProvider?: 'aave' | 'balancer' | 'uniswap-v3';
  steps: ExecutionStep[];
}

export interface GasStrategy {
  baseFee: bigint;
  maxPriorityFee: bigint;
  maxFeePerGas: bigint;
  gasLimit: bigint;
}

export interface ExecutionStep {
  type: 'swap' | 'flash-loan' | 'liquidate' | 'transfer';
  protocol: string;
  params: any;
}

export interface Metrics {
  opportunitiesSeen: number;
  opportunitiesExecuted: number;
  successfulExecutions: number;
  failedExecutions: number;
  totalProfitWei: bigint;
  totalGasSpent: bigint;
  averageSuccessRate: number;
  strategyBreakdown: Map<OpportunityType, StrategyMetrics>;
}

export interface StrategyMetrics {
  count: number;
  successful: number;
  totalProfit: bigint;
  averageProfit: bigint;
}
