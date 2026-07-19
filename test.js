const { initDb, getDb, seedData } = require('./src/db/database');
const AdvancePayoutService = require('./src/services/AdvancePayoutService');
const ReconciliationService = require('./src/services/ReconciliationService');
const WithdrawalService = require('./src/services/WithdrawalService');
const { v4: uuidv4 } = require('uuid');

async function runTests() {
  console.log("--- Starting Tests ---");
  try {
    await initDb();
    await seedData();
    const db = await getDb();

    // Setup Mock Data
    const userId = 'john_doe';
    const saleId = uuidv4();
    
    console.log("1. Creating Mock Sale...");
    await db.run(
      `INSERT INTO sales (id, user_id, brand, status, earning) VALUES (?, ?, ?, 'pending', ?)`,
      [saleId, userId, 'brand_1', 100.00]
    );

    // Test Advance Payout
    console.log("2. Processing Advance Payout...");
    const advanceResult = await AdvancePayoutService.processAdvancePayouts(userId);
    console.log("Advance Payout Result:", advanceResult);
    if (advanceResult.total_advance_paid !== 10) throw new Error("Expected 10 advance");

    // Test Reconcile Sale (Approve)
    console.log("3. Reconciling Sale (Approved)...");
    const reconcileResult = await ReconciliationService.reconcileSale(saleId, 'approved');
    console.log("Reconcile Result:", reconcileResult);
    if (reconcileResult.adjustment !== 90) throw new Error("Expected 90 remaining payout");

    // Check Balance
    const user = await db.get("SELECT withdrawable_balance FROM users WHERE id = ?", [userId]);
    console.log("User Balance:", user.withdrawable_balance);
    if (user.withdrawable_balance !== 100) throw new Error("Expected balance 100");

    // Test Withdrawal
    console.log("4. Requesting Withdrawal...");
    const withdrawalResult = await WithdrawalService.requestWithdrawal(userId, 50);
    console.log("Withdrawal Result:", withdrawalResult);
    if (!withdrawalResult.success) throw new Error("Withdrawal failed");

    // Check 24-hr restriction
    console.log("5. Checking 24hr restriction...");
    const badWithdrawal = await WithdrawalService.requestWithdrawal(userId, 10);
    console.log("Bad Withdrawal Result:", badWithdrawal);
    if (badWithdrawal.success) throw new Error("Should have failed 24hr check");

    // Test failed payout recovery
    console.log("6. Handling failed payout...");
    const failedResult = await WithdrawalService.handleFailedPayout(withdrawalResult.payoutId, 'failed');
    console.log("Failed Payout Result:", failedResult);
    if (!failedResult.success) throw new Error("Failed payout recovery failed");

    const finalUser = await db.get("SELECT withdrawable_balance FROM users WHERE id = ?", [userId]);
    console.log("Final User Balance:", finalUser.withdrawable_balance);
    if (finalUser.withdrawable_balance !== 100) throw new Error("Expected balance restored to 100");

    console.log("--- All Tests Passed Successfully! ---");
  } catch (err) {
    console.error("Test failed with error:", err);
    process.exit(1);
  }
}

runTests();
