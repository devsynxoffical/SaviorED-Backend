import express from 'express';
import { body, validationResult } from 'express-validator';
import User from '../models/User.model.js';
import { protect } from '../middleware/auth.middleware.js';

const router = express.Router();

// @route   GET /api/users/profile
// @desc    Get user profile
// @access  Private
router.get('/profile', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    res.json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        level: user.level,
        experiencePoints: user.experiencePoints,
        totalFocusHours: user.totalFocusHours,
        totalCoins: user.totalCoins,
        totalSessions: user.totalSessions,
        completedSessions: user.completedSessions,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Server error',
    });
  }
});

// @route   PUT /api/users/profile
// @desc    Update user profile
// @access  Private
router.put(
  '/profile',
  protect,
  [
    body('name').optional().trim(),
    body('avatar').optional().isString(), // Allow local asset paths like 'assets/...'
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          errors: errors.array(),
        });
      }

      const { name, avatar } = req.body;
      const updateData = {};

      if (name) updateData.name = name;
      if (avatar) updateData.avatar = avatar;

      const user = await User.findByIdAndUpdate(
        req.user._id,
        updateData,
        { new: true, runValidators: true }
      );

      res.json({
        success: true,
        user: {
          id: user._id,
          email: user.email,
          name: user.name,
          avatar: user.avatar,
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message || 'Server error',
      });
    }
  }
);

// @route   DELETE /api/users/account
// @desc    Permanently delete current user account and associated data
// @access  Private
router.delete('/account', protect, async (req, res) => {
  try {
    const userId = req.user._id;

    const FocusSession = (await import('../models/FocusSession.model.js')).default;
    const Castle = (await import('../models/Castle.model.js')).default;
    const UserItem = (await import('../models/UserItem.model.js')).default;
    const TreasureChest = (await import('../models/TreasureChest.model.js')).default;

    // Delete dependent records first
    await FocusSession.deleteMany({ userId });
    await Castle.deleteMany({ userId });
    await UserItem.deleteMany({ userId });
    await TreasureChest.deleteMany({ userId });

    // Delete user account
    await User.findByIdAndDelete(userId);

    return res.json({
      success: true,
      message: 'Account deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Server error',
    });
  }
});

// @route   GET /api/users/:id
// @desc    Get user by ID
// @access  Private
router.get('/:id', protect, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        level: user.level,
        experiencePoints: user.experiencePoints,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Server error',
    });
  }
});

export default router;

