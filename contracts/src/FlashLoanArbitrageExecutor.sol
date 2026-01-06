// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "./interfaces/IFlashLoanReceiver.sol";
import "./interfaces/IDEXRouter.sol";

/**
 * @title FlashLoanArbitrageExecutor
 * @notice Executes MEV strategies using flash loans from multiple providers
 * @dev Supports Aave, Balancer, and Uniswap V3 flash loans
 */
contract FlashLoanArbitrageExecutor is ReentrancyGuard, Ownable {
    // Flash loan providers
    address public immutable AAVE_LENDING_POOL;
    address public immutable BALANCER_VAULT;
    
    // Allowlist for security
    mapping(address => bool) public allowedTokens;
    mapping(address => bool) public allowedDEXs;
    mapping(address => bool) public allowedExecutors;
    
    // Emergency controls
    bool public paused;
    uint256 public maxPositionSize;
    
    // Events
    event FlashLoanExecuted(address indexed token, uint256 amount, uint256 profit);
    event ArbitrageExecuted(address[] path, uint256 profitWei);
    event EmergencyWithdraw(address indexed token, uint256 amount);
    
    // Errors
    error Unauthorized();
    error Paused();
    error TokenNotAllowed(address token);
    error DEXNotAllowed(address dex);
    error ExcessivePosition(uint256 amount, uint256 max);
    error InsufficientProfit();
    error FlashLoanFailed();
    
    modifier onlyAllowedExecutor() {
        if (!allowedExecutors[msg.sender] && msg.sender != owner()) {
            revert Unauthorized();
        }
        _;
    }
    
    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }
    
    constructor(
        address _aaveLendingPool,
        address _balancerVault,
        uint256 _maxPositionSize
    ) Ownable(msg.sender) {
        AAVE_LENDING_POOL = _aaveLendingPool;
        BALANCER_VAULT = _balancerVault;
        maxPositionSize = _maxPositionSize;
        
        // Owner is automatically an allowed executor
        allowedExecutors[msg.sender] = true;
    }
    
    /**
     * @notice Execute flash loan from Aave
     */
    function executeAaveFlashLoan(
        address[] calldata assets,
        uint256[] calldata amounts,
        bytes calldata params
    ) external onlyAllowedExecutor whenNotPaused nonReentrant {
        // Validate tokens
        for (uint i = 0; i < assets.length; i++) {
            if (!allowedTokens[assets[i]]) revert TokenNotAllowed(assets[i]);
            if (amounts[i] > maxPositionSize) revert ExcessivePosition(amounts[i], maxPositionSize);
        }
        
        // Initiate flash loan
        ILendingPool(AAVE_LENDING_POOL).flashLoan(
            address(this),
            assets,
            amounts,
            new uint256[](assets.length), // modes (0 = no debt)
            address(this),
            params,
            0 // referral code
        );
    }
    
    /**
     * @notice Aave flash loan callback
     */
    function executeOperation(
        address[] calldata assets,
        uint256[] calldata amounts,
        uint256[] calldata premiums,
        address initiator,
        bytes calldata params
    ) external returns (bool) {
        if (msg.sender != AAVE_LENDING_POOL) revert Unauthorized();
        if (initiator != address(this)) revert Unauthorized();
        
        // Decode and execute strategy
        _executeStrategy(params);
        
        // Approve repayment
        for (uint i = 0; i < assets.length; i++) {
            uint256 amountOwed = amounts[i] + premiums[i];
            IERC20(assets[i]).approve(AAVE_LENDING_POOL, amountOwed);
        }
        
        return true;
    }
    
    /**
     * @notice Execute flash loan from Balancer
     */
    function executeBalancerFlashLoan(
        address[] calldata tokens,
        uint256[] calldata amounts,
        bytes calldata params
    ) external onlyAllowedExecutor whenNotPaused nonReentrant {
        // Validate
        for (uint i = 0; i < tokens.length; i++) {
            if (!allowedTokens[tokens[i]]) revert TokenNotAllowed(tokens[i]);
            if (amounts[i] > maxPositionSize) revert ExcessivePosition(amounts[i], maxPositionSize);
        }
        
        IBalancerVault(BALANCER_VAULT).flashLoan(
            address(this),
            tokens,
            amounts,
            params
        );
    }
    
    /**
     * @notice Balancer flash loan callback
     */
    function receiveFlashLoan(
        address[] memory tokens,
        uint256[] memory amounts,
        uint256[] memory feeAmounts,
        bytes memory params
    ) external {
        if (msg.sender != BALANCER_VAULT) revert Unauthorized();
        
        // Execute strategy
        _executeStrategy(params);
        
        // Repay (Balancer takes repayment automatically)
        for (uint i = 0; i < tokens.length; i++) {
            uint256 amountOwed = amounts[i] + feeAmounts[i];
            IERC20(tokens[i]).transfer(BALANCER_VAULT, amountOwed);
        }
    }
    
    /**
     * @notice Internal strategy execution
     */
    function _executeStrategy(bytes memory params) internal {
        // Decode execution steps
        (bytes[] memory calls) = abi.decode(params, (bytes[]));
        
        // Execute each step
        for (uint i = 0; i < calls.length; i++) {
            _executeCall(calls[i]);
        }
    }
    
    /**
     * @notice Execute individual call
     */
    function _executeCall(bytes memory data) internal {
        // Decode call data
        (address target, bytes memory callData) = abi.decode(data, (address, bytes));
        
        // Validate target is allowed
        if (!allowedDEXs[target]) revert DEXNotAllowed(target);
        
        // Execute call
        (bool success, ) = target.call(callData);
        if (!success) revert FlashLoanFailed();
    }
    
    /**
     * @notice Execute DEX arbitrage
     */
    function executeArbitrage(
        address[] calldata path,
        address[] calldata routers,
        uint256 amountIn
    ) external onlyAllowedExecutor whenNotPaused nonReentrant {
        if (amountIn > maxPositionSize) revert ExcessivePosition(amountIn, maxPositionSize);
        
        uint256 initialBalance = address(this).balance;
        
        // Execute multi-hop arbitrage
        uint256 currentAmount = amountIn;
        
        for (uint i = 0; i < routers.length; i++) {
            if (!allowedDEXs[routers[i]]) revert DEXNotAllowed(routers[i]);
            
            address[] memory swapPath = new address[](2);
            swapPath[0] = path[i];
            swapPath[1] = path[i + 1];
            
            // Approve router
            IERC20(swapPath[0]).approve(routers[i], currentAmount);
            
            // Execute swap
            uint[] memory amounts = IDEXRouter(routers[i]).swapExactTokensForTokens(
                currentAmount,
                0, // Accept any amount (slippage handled off-chain)
                swapPath,
                address(this),
                block.timestamp
            );
            
            currentAmount = amounts[amounts.length - 1];
        }
        
        // Verify profit
        uint256 finalBalance = address(this).balance;
        if (finalBalance <= initialBalance) revert InsufficientProfit();
        
        emit ArbitrageExecuted(path, finalBalance - initialBalance);
    }
    
    /**
     * @notice Add token to allowlist
     */
    function addAllowedToken(address token) external onlyOwner {
        allowedTokens[token] = true;
    }
    
    /**
     * @notice Add DEX to allowlist
     */
    function addAllowedDEX(address dex) external onlyOwner {
        allowedDEXs[dex] = true;
    }
    
    /**
     * @notice Add executor to allowlist
     */
    function addAllowedExecutor(address executor) external onlyOwner {
        allowedExecutors[executor] = true;
    }
    
    /**
     * @notice Emergency pause
     */
    function pause() external onlyOwner {
        paused = true;
    }
    
    /**
     * @notice Unpause
     */
    function unpause() external onlyOwner {
        paused = false;
    }
    
    /**
     * @notice Emergency withdraw
     */
    function emergencyWithdraw(address token, uint256 amount) external onlyOwner {
        if (token == address(0)) {
            payable(owner()).transfer(amount);
        } else {
            IERC20(token).transfer(owner(), amount);
        }
        
        emit EmergencyWithdraw(token, amount);
    }
    
    /**
     * @notice Update max position size
     */
    function setMaxPositionSize(uint256 newMax) external onlyOwner {
        maxPositionSize = newMax;
    }
    
    receive() external payable {}
}

// Minimal interfaces
interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface ILendingPool {
    function flashLoan(
        address receiverAddress,
        address[] calldata assets,
        uint256[] calldata amounts,
        uint256[] calldata modes,
        address onBehalfOf,
        bytes calldata params,
        uint16 referralCode
    ) external;
}

interface IBalancerVault {
    function flashLoan(
        address recipient,
        address[] memory tokens,
        uint256[] memory amounts,
        bytes memory userData
    ) external;
}
