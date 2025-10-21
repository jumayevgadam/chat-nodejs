const pool = require('./db');

// Store active socket connections
const activeUsers = new Map(); // username -> socket.id

function initializeSocket(io) {
  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    // User joins with username
    socket.on('join', async (username) => {
      try {
        // Check if user exists
        const userResult = await pool.query(
          'SELECT id FROM users WHERE username = $1',
          [username]
        );

        if (userResult.rows.length === 0) {
          socket.emit('error', { message: 'User not found' });
          return;
        }

        // Store active user
        activeUsers.set(username, socket.id);
        socket.username = username;

        console.log(`${username} joined with socket ${socket.id}`);
        
        // Notify user they're connected
        socket.emit('joined', { 
          username, 
          message: 'Successfully connected',
          online_users: Array.from(activeUsers.keys())
        });

        // Broadcast to others that user is online
        socket.broadcast.emit('user_online', { username });

        // Send unread message count
        const unreadResult = await pool.query(
          `SELECT COUNT(*) as unread_count
           FROM messages m
           JOIN users r ON m.receiver_id = r.id
           WHERE r.username = $1 AND m.is_read = FALSE`,
          [username]
        );
        
        socket.emit('unread_count', { 
          count: parseInt(unreadResult.rows[0].unread_count) 
        });

      } catch (error) {
        console.error('Error on join:', error);
        socket.emit('error', { message: error.message });
      }
    });

    // Send message via Socket.IO.
    socket.on('send_message', async (data) => {
      try {
        const { receiver_username, message } = data;
        const sender_username = socket.username;

        if (!sender_username) {
          socket.emit('error', { message: 'You must join first' });
          return;
        }

        if (!receiver_username || !message) {
          socket.emit('error', { message: 'Receiver and message are required' });
          return;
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

        if (receiverResult.rows.length === 0) {
          socket.emit('error', { message: 'Receiver not found' });
          return;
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

        // Get full message details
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

        // Send to receiver if online
        const receiverSocketId = activeUsers.get(receiver_username);
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('new_message', fullMessage);
        }

        // Confirm to sender
        socket.emit('message_sent', fullMessage);

        console.log(`Message from ${sender_username} to ${receiver_username}: ${message}`);

      } catch (error) {
        console.error('Error sending message:', error);
        socket.emit('error', { message: error.message });
      }
    });

    // Load conversation
    socket.on('load_conversation', async (data) => {
      try {
        const { other_username } = data;
        const my_username = socket.username;

        if (!my_username) {
          socket.emit('error', { message: 'You must join first' });
          return;
        }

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
          [my_username, other_username]
        );

        socket.emit('conversation_loaded', {
          other_user: other_username,
          messages: result.rows
        });

        // Mark messages as read
        await pool.query(
          `UPDATE messages m
           SET is_read = TRUE
           FROM users s, users r
           WHERE m.sender_id = s.id 
             AND m.receiver_id = r.id
             AND s.username = $1 
             AND r.username = $2 
             AND m.is_read = FALSE`,
          [other_username, my_username]
        );

      } catch (error) {
        console.error('Error loading conversation:', error);
        socket.emit('error', { message: error.message });
      }
    });

    // User typing indicator (optional feature)
    socket.on('typing', (data) => {
      const { receiver_username } = data;
      const receiverSocketId = activeUsers.get(receiver_username);
      
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('user_typing', {
          username: socket.username
        });
      }
    });

    // User stopped typing (optional feature)
    socket.on('stop_typing', (data) => {
      const { receiver_username } = data;
      const receiverSocketId = activeUsers.get(receiver_username);
      
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('user_stop_typing', {
          username: socket.username
        });
      }
    });

    // Disconnect handler
    socket.on('disconnect', () => {
      if (socket.username) {
        activeUsers.delete(socket.username);
        console.log(`${socket.username} disconnected`);
        
        // Notify others user is offline
        socket.broadcast.emit('user_offline', { username: socket.username });
      }
    });
  });
}

// Export both the initialization function and activeUsers map
module.exports = {
  initializeSocket,
  activeUsers
};