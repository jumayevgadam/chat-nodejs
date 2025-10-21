
## Step 3: Project Structure Of Chat App

Your project structure should now look like this:
```
chat-app/
├── .env
├── db.js
├── socket.js          
├── server.js         
├── client.html
├── database.sql
├── package.json
└── node_modules/
```

## Postman Testing Guide

### 1. **Get All Users**
```
GET http://localhost:3000/api/users
```

### 2. **Send Direct Message**
```
POST http://localhost:3000/api/messages
Content-Type: application/json

{
  "sender_username": "John",
  "receiver_username": "Alice",
  "message": "Hey Alice, this is from Postman!"
}
```

### 3. **Get Conversation Between Two Users**
```
GET http://localhost:3000/api/messages/John/Alice
```

### 4. **Get All Messages for a User (Inbox)**
```
GET http://localhost:3000/api/messages/user/John
```

### 5. **Get Unread Message Count**
```
GET http://localhost:3000/api/messages/unread/Alice
```

### 6. **Mark Messages as Read**
```
PUT http://localhost:3000/api/messages/read/Alice/John

(This marks all messages from John to Alice as read)
Step 6: Complete Testing Flow

    Start the server:

bash

node server.js

    Open two browser windows:
        Window 1: Login as "John"
        Window 2: Login as "Alice"
    In Postman, send a message:

json

POST http://localhost:3000/api/messages
{
  "sender_username": "Bob",
  "receiver_username": "John",
  "message": "Hello from Postman!"
}
```

4. **Watch the message appear in John's browser in real-time!**

5. **Get the conversation in Postman:**
```
GET http://localhost:3000/api/messages/John/Bob

You'll see the complete conversation with sender_id, receiver_id, sender_username, and receiver_username!

Now you have a proper direct messaging system with sender and receiver functionality! 🎉

2. **Test REST API in Postman:**
```
GET http://localhost:3000/api/users
GET http://localhost:3000/api/users/online

POST http://localhost:3000/api/messages
{
  "sender_username": "John",
  "receiver_username": "Alice",
  "message": "Hello from Postman!"
}

GET http://localhost:3000/api/messages/John/Alice

    Test WebSocket in Browser:
        Open client.html in two browser windows
        Login as different users
        Send messages and watch them appear in real-time

Now your Socket.IO code is cleanly separated into its own module! This makes the code:

    ✅ More organized
    ✅ Easier to maintain
    ✅ Easier to test
    ✅ Reusable across different projects

The socket.js file handles all WebSocket logic, while server.js focuses on REST API endpoints and server setup.


