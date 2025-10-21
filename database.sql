-- Users table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Messages table with sender and receiver
CREATE TABLE messages (
    id SERIAL PRIMARY KEY,
    sender_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    receiver_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert test users
INSERT INTO users (username) VALUES 
    ('John'),
    ('Alice'),
    ('Bob'),
    ('Emma');

-- Insert some test messages
INSERT INTO messages (sender_id, receiver_id, message) VALUES 
    (1, 2, 'Hi Alice, how are you?'),
    (2, 1, 'Hey John! I am doing great!'),
    (1, 3, 'Hey Bob, ready for the meeting?'),
    (3, 1, 'Yes, see you in 10 minutes'),
    (2, 3, 'Bob, did you finish the report?');