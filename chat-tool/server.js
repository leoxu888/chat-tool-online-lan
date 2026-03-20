const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Serve static files from public folder
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage
const connectedUsers = new Map();
let messages = [];

function generateUserId() {
  return 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function getOnlineUsers() {
  const users = [];
  connectedUsers.forEach((user) => {
    users.push({ id: user.id, username: user.username });
  });
  return users;
}

function isUsernameTaken(username) {
  let taken = false;
  connectedUsers.forEach((user) => {
    if (user.username.toLowerCase() === username.toLowerCase()) {
      taken = true;
    }
  });
  return taken;
}

// Socket.io
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  
  let currentUser = null;

  socket.on('join', (username, callback) => {
    const name = username?.trim()?.substring(0, 20) || '';
    
    if (!name) {
      callback({ success: false, error: 'Username required' });
      return;
    }

    if (isUsernameTaken(name)) {
      callback({ success: false, error: 'Username taken' });
      return;
    }

    currentUser = {
      id: generateUserId(),
      username: name
    };
    
    connectedUsers.set(socket.id, currentUser);
    
    callback({
      success: true,
      user: currentUser,
      users: getOnlineUsers(),
      messages: messages.slice(-100)
    });

    socket.broadcast.emit('userJoined', {
      user: currentUser,
      users: getOnlineUsers()
    });
    
    // System message
    io.emit('systemMessage', {
      id: 'sys_' + Date.now(),
      type: 'system',
      text: currentUser.username + ' joined'
    });
  });

  socket.on('message', (content, callback) => {
    if (!currentUser) return;
    
    const text = content?.trim()?.substring(0, 1000) || '';
    if (!text) return;

    const message = {
      id: 'msg_' + Date.now(),
      userId: currentUser.id,
      username: currentUser.username,
      content: text,
      timestamp: new Date().toISOString(),
      reactions: {}
    };

    messages.push(message);
    if (messages.length > 500) messages = messages.slice(-500);

    io.emit('newMessage', message);
    
    if (callback) callback({ success: true });
  });

  socket.on('typing', () => {
    if (currentUser) {
      socket.broadcast.emit('userTyping', { username: currentUser.username });
    }
  });

  socket.on('stopTyping', () => {
    if (currentUser) {
      socket.broadcast.emit('userStoppedTyping');
    }
  });

  socket.on('react', ({ messageId, reaction }, callback) => {
    const message = messages.find(m => m.id === messageId);
    if (message) {
      if (!message.reactions) message.reactions = {};
      if (message.reactions[reaction] === currentUser.id) {
        delete message.reactions[reaction];
      } else {
        message.reactions[reaction] = currentUser.id;
      }
      io.emit('messageReaction', { messageId, reactions: message.reactions });
    }
    if (callback) callback({ success: true });
  });

  socket.on('delete', (messageId, callback) => {
    const index = messages.findIndex(m => m.id === messageId && m.userId === currentUser?.id);
    if (index !== -1) {
      messages.splice(index, 1);
      io.emit('messageDeleted', { messageId });
    }
    if (callback) callback({ success: true });
  });

  socket.on('clearChat', (callback) => {
    messages = [];
    io.emit('chatCleared');
    if (callback) callback({ success: true });
  });

  socket.on('disconnect', () => {
    if (currentUser) {
      connectedUsers.delete(socket.id);
      io.emit('userLeft', { user: currentUser, users: getOnlineUsers() });
      io.emit('systemMessage', {
        id: 'sys_' + Date.now(),
        type: 'system',
        text: currentUser.username + ' left'
      });
    }
  });
});

server.listen(PORT, () => {
  console.log('Chat app running on port', PORT);
});
