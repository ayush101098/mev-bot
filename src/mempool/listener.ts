import WebSocket from 'ws';
import { ethers } from 'ethers';
import { PendingTransaction } from '../types';
import { logger } from '../utils/logger';

export class MempoolListener {
  private ws: WebSocket | null = null;
  private provider: ethers.WebSocketProvider;
  private isRunning = false;
  private reconnectAttempts = 0;
  private readonly MAX_RECONNECT_ATTEMPTS = 10;

  constructor(
    private wsUrl: string,
    private onTransaction: (tx: PendingTransaction) => void,
    private minTxValueWei: bigint,
    private minGasPriceGwei: number
  ) {
    this.provider = new ethers.WebSocketProvider(wsUrl);
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Mempool listener already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting mempool listener...');

    try {
      await this.connectWebSocket();
      await this.subscribeToPendingTransactions();
      logger.info('Mempool listener started successfully');
    } catch (error) {
      logger.error({ error }, 'Failed to start mempool listener');
      this.isRunning = false;
      throw error;
    }
  }

  private async connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);

      this.ws.on('open', () => {
        logger.info('WebSocket connection established');
        this.reconnectAttempts = 0;
        resolve();
      });

      this.ws.on('error', (error) => {
        logger.error({ error }, 'WebSocket error');
        reject(error);
      });

      this.ws.on('close', () => {
        logger.warn('WebSocket connection closed');
        if (this.isRunning) {
          this.handleReconnect();
        }
      });
    });
  }

  private async subscribeToPendingTransactions(): Promise<void> {
    this.provider.on('pending', async (txHash) => {
      try {
        const tx = await this.provider.getTransaction(txHash);
        if (!tx) return;

        // Apply filters
        if (!this.passesFilters(tx)) return;

        // Convert to our type
        const pendingTx = this.convertTransaction(tx);
        
        // Pass to handler
        this.onTransaction(pendingTx);
      } catch (error) {
        // Silently ignore - transaction might have been mined
      }
    });

    logger.info('Subscribed to pending transactions');
  }

  private passesFilters(tx: ethers.TransactionResponse): boolean {
    // Filter 1: Minimum transaction value
    if (tx.value < this.minTxValueWei) {
      return false;
    }

    // Filter 2: Minimum gas price
    const gasPrice = tx.gasPrice || tx.maxFeePerGas || 0n;
    const gasPriceGwei = Number(gasPrice) / 1e9;
    if (gasPriceGwei < this.minGasPriceGwei) {
      return false;
    }

    // Filter 3: Must have a 'to' address (no contract creation for now)
    if (!tx.to) {
      return false;
    }

    // Filter 4: Must have calldata (we're looking for contract interactions)
    if (!tx.data || tx.data === '0x') {
      return false;
    }

    return true;
  }

  private convertTransaction(tx: ethers.TransactionResponse): PendingTransaction {
    return {
      hash: tx.hash,
      from: tx.from,
      to: tx.to,
      value: tx.value,
      data: tx.data,
      gasLimit: tx.gasLimit,
      gasPrice: tx.gasPrice || 0n,
      maxFeePerGas: tx.maxFeePerGas || undefined,
      maxPriorityFeePerGas: tx.maxPriorityFeePerGas || undefined,
      nonce: tx.nonce,
      chainId: Number(tx.chainId),
    };
  }

  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.MAX_RECONNECT_ATTEMPTS) {
      logger.error('Max reconnection attempts reached. Stopping listener.');
      this.stop();
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    
    logger.info(
      `Attempting to reconnect (${this.reconnectAttempts}/${this.MAX_RECONNECT_ATTEMPTS}) in ${delay}ms`
    );

    setTimeout(async () => {
      try {
        await this.connectWebSocket();
        await this.subscribeToPendingTransactions();
        logger.info('Reconnected successfully');
      } catch (error) {
        logger.error({ error }, 'Reconnection failed');
        this.handleReconnect();
      }
    }, delay);
  }

  stop(): void {
    logger.info('Stopping mempool listener...');
    this.isRunning = false;
    
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.provider.removeAllListeners();
    logger.info('Mempool listener stopped');
  }

  isListening(): boolean {
    return this.isRunning;
  }
}
