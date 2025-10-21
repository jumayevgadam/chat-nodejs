const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const pool = require('./db');
const { initializeSocket, activeUsers } = require('./socket');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Initialize Socket.IO
initializeSocket(io);

// ============= REST API ENDPOINTS =============

// Get all users
app.get('/api/users', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, username, created_at FROM users ORDER BY username');
    res.status(200).json({
      success: true,
      count: result.rows.length,
      users: result.rows
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create new user
app.post('/api/users', async (req, res) => {
  try {
    const { username } = req.body;
    
    if (!username) {
      return res.status(400).json({ success: false, error: 'Username is required' });
    }

    const result = await pool.query(
      'INSERT INTO users (username) VALUES ($1) RETURNING *',
      [username]
    );

    res.status(200).json({
      success: true,
      user: result.rows[0]
    });
  } catch (error) {
    if (error.code === '23505') { // Unique violation
      res.status(400).json({ success: false, error: 'Username already exists' });
    } else {
      console.error('Error creating user:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
});

// Send message via REST API
app.post('/api/messages', async (req, res) => {
  try {
    const { sender_username, receiver_username, message } = req.body;

    if (!sender_username || !receiver_username || !message) {
      return res.status(400).json({ 
        success: false, 
        error: 'sender_username, receiver_username, and message are required' 
      });
    }

    // Get sender and receiver IDs
    const senderResult = await pool.query(
      'SELECT id FROM users WHERE username = $1',
      [sender_username]
    );

    const receiverResult = await pool.query(
      'SELECT id FROM users WHERE username = $1',
      [receiver_username]
    );

    if (senderResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Sender not found' });
    }

    if (receiverResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Receiver not found' });
    }

    const senderId = senderResult.rows[0].id;
    const receiverId = receiverResult.rows[0].id;

    // Insert message
    const result = await pool.query(
      `INSERT INTO messages (sender_id, receiver_id, message) 
       VALUES ($1, $2, $3) RETURNING *`,
      [senderId, receiverId, message]
    );

    const newMessage = result.rows[0];

    // Get full message details with usernames
    const messageDetails = await pool.query(
      `SELECT m.*, 
              s.username as sender_username, 
              r.username as receiver_username
       FROM messages m
       JOIN users s ON m.sender_id = s.id
       JOIN users r ON m.receiver_id = r.id
       WHERE m.id = $1`,
      [newMessage.id]
    );

    const fullMessage = messageDetails.rows[0];

    // Emit to receiver if they're online
    const receiverSocketId = activeUsers.get(receiver_username);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('new_message', fullMessage);
    }

    // Emit to sender for confirmation
    const senderSocketId = activeUsers.get(sender_username);
    if (senderSocketId) {
      io.to(senderSocketId).emit('message_sent', fullMessage);
    }

    res.status(200).json({
      success: true,
      message: fullMessage
    });
  } catch (error) {
    console.error('Error sending message:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get conversation between two users.
app.get('/api/messages/:user1/:user2', async (req, res) => {
  try {
    const { user1, user2 } = req.params;

    const result = await pool.query(
      `SELECT m.*, 
              s.username as sender_username, 
              r.username as receiver_username
       FROM messages m
       JOIN users s ON m.sender_id = s.id
       JOIN users r ON m.receiver_id = r.id
       WHERE (s.username = $1 AND r.username = $2) 
          OR (s.username = $2 AND r.username = $1)
       ORDER BY m.created_at ASC`,
      [user1, user2]
    );

    res.status(200).json({
      success: true,
      count: result.rows.length,
      messages: result.rows
    });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get all messages for a user (inbox)
app.get('/api/messages/user/:username', async (req, res) => {
  try {
    const { username } = req.params;

    const result = await pool.query(
      `SELECT m.*, 
              s.username as sender_username, 
              r.username as receiver_username
       FROM messages m
       JOIN users s ON m.sender_id = s.id
       JOIN users r ON m.receiver_id = r.id
       WHERE s.username = $1 OR r.username = $1
       ORDER BY m.created_at DESC
       LIMIT 100`,
      [username]
    );

    res.status(200).json({
      success: true,
      count: result.rows.length,
      messages: result.rows
    });
  } catch (error) {
    console.error('Error fetching user messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get unread messages count
app.get('/api/messages/unread/:username', async (req, res) => {
  try {
    const { username } = req.params;

    const result = await pool.query(
      `SELECT COUNT(*) as unread_count
       FROM messages m
       JOIN users r ON m.receiver_id = r.id
       WHERE r.username = $1 AND m.is_read = FALSE`,
      [username]
    );

    res.status(200).json({
      success: true,
      unread_count: parseInt(result.rows[0].unread_count)
    });
  } catch (error) {
    console.error('Error fetching unread count:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Mark messages as read.
app.put('/api/messages/read/:username/:sender', async (req, res) => {
  try {
    const { username, sender } = req.params;

    await pool.query(
      `UPDATE messages m
       SET is_read = TRUE
       FROM users s, users r
       WHERE m.sender_id = s.id 
            AND m.receiver_id = r.id
            AND s.username = $1 
            AND r.username = $2 
            AND m.is_read = FALSE`,
      [sender, username]
    );

    res.status(200).json({
      success: true,
      message: 'Messages marked as read'
    });
  } catch (error) {
    console.error('Error marking messages as read:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get online users.
app.get('/api/users/online', (req, res) => {
  res.status(200).json({
    success: true,
    online_users: Array.from(activeUsers.keys()),
    count: activeUsers.size
  });
});

// Delete all messages (for testing)
app.delete('/api/messages', async (req, res) => {
  try {
    await pool.query('DELETE FROM messages');
    res.status(200).json({ success: true, message: 'All messages deleted' });
  } catch (error) {
    console.error('Error deleting messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`\nTest in Postman:`);
  console.log(`GET  http://localhost:${PORT}/api/users`);
  console.log(`GET  http://localhost:${PORT}/api/users/online`);
  console.log(`POST http://localhost:${PORT}/api/messages`);
  console.log(`GET  http://localhost:${PORT}/api/messages/John/Alice`);
});

