const express = require('express');
const AdvancePayoutService = require('../services/AdvancePayoutService');
const ReconciliationService = require('../services/ReconciliationService');
const WithdrawalService = require('../services/WithdrawalService');
const { getDb } = require('../db/database');

const router = express.Router();

// 1. Advance Payout Job Endpoint
router.post('/payouts/advance', async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }
    
    const result = await AdvancePayoutService.processAdvancePayouts(userId);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Reconcile Sale Endpoint
router.post('/sales/:saleId/reconcile', async (req, res) => {
  try {
    const { saleId } = req.params;
    const { status } = req.body; // 'approved' or 'rejected'
    
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const result = await ReconciliationService.reconcileSale(saleId, status);
    if (!result.success) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Request Withdrawal Endpoint
router.post('/withdrawals', async (req, res) => {
  try {
    const { userId, amount } = req.body;
    
    if (!userId || !amount) {
      return res.status(400).json({ error: 'userId and amount are required' });
    }

    const result = await WithdrawalService.requestWithdrawal(userId, amount);
    if (!result.success) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Update Failed Payout Endpoint (Webhook/Admin)
router.post('/withdrawals/:payoutId/status', async (req, res) => {
  try {
    const { payoutId } = req.params;
    const { status } = req.body; // 'cancelled', 'rejected', 'failed'
    
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const result = await WithdrawalService.handleFailedPayout(payoutId, status);
    if (!result.success) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper Endpoints for testing

// Get User Balance
router.get('/users/:userId/balance', async (req, res) => {
  try {
    const db = await getDb();
    const user = await db.get('SELECT id, withdrawable_balance, last_withdrawal_at FROM users WHERE id = ?', [req.params.userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create a mock sale for testing
router.post('/sales/mock', async (req, res) => {
  try {
    const { id, userId, brand, earning } = req.body;
    const db = await getDb();
    await db.run(
      `INSERT INTO sales (id, user_id, brand, status, earning) VALUES (?, ?, ?, 'pending', ?)`,
      [id, userId, brand, earning]
    );
    res.json({ message: 'Mock sale created', id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
