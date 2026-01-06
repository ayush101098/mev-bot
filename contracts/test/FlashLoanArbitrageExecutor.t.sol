// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/FlashLoanArbitrageExecutor.sol";

contract FlashLoanArbitrageExecutorTest is Test {
    FlashLoanArbitrageExecutor public executor;
    
    address constant AAVE_POOL = 0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9;
    address constant BALANCER_VAULT = 0xBA12222222228d8Ba445958a75a0704d566BF2C8;
    address constant WETH = 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2;
    address constant DAI = 0x6B175474E89094C44Da98b954EedeAC495271d0F;
    
    function setUp() public {
        // Fork mainnet
        vm.createSelectFork(vm.envString("ETHEREUM_RPC_HTTP"));
        
        executor = new FlashLoanArbitrageExecutor(
            AAVE_POOL,
            BALANCER_VAULT,
            1000 ether
        );
        
        // Setup allowlists
        executor.addAllowedToken(WETH);
        executor.addAllowedToken(DAI);
    }
    
    function testInitialization() public {
        assertEq(executor.AAVE_LENDING_POOL(), AAVE_POOL);
        assertEq(executor.BALANCER_VAULT(), BALANCER_VAULT);
        assertEq(executor.maxPositionSize(), 1000 ether);
    }
    
    function testAllowlist() public {
        assertTrue(executor.allowedTokens(WETH));
        assertTrue(executor.allowedTokens(DAI));
        assertFalse(executor.allowedTokens(address(0x123)));
    }
    
    function testUnauthorizedExecution() public {
        address[] memory assets = new address[](1);
        assets[0] = WETH;
        
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 1 ether;
        
        vm.prank(address(0x123));
        vm.expectRevert(FlashLoanArbitrageExecutor.Unauthorized.selector);
        executor.executeAaveFlashLoan(assets, amounts, "");
    }
    
    function testPause() public {
        executor.pause();
        assertTrue(executor.paused());
        
        address[] memory assets = new address[](1);
        assets[0] = WETH;
        
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 1 ether;
        
        vm.expectRevert(FlashLoanArbitrageExecutor.Paused.selector);
        executor.executeAaveFlashLoan(assets, amounts, "");
    }
}
