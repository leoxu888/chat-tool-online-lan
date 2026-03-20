// ========================================
// Chat App Client - Fixed & Improved
// ========================================

// State
var socket = null;
var currentUser = null;
var users = [];
var messages = [];
var typingTimeout = null;
var unreadCount = 0;
var selectedMessageId = null;
var isConnected = false;

// DOM Elements
function getEl(sel) { return document.querySelector(sel); }

var elements = {
  joinScreen: getEl('#join-screen'),
  chatScreen: getEl('#chat-screen'),
  joinForm: getEl('#join-form'),
  usernameInput: getEl('#username-input'),
  currentUsername: getEl('#current-username'),
  currentUserAvatar: getEl('#current-user-avatar'),
  editUsernameBtn: getEl('#edit-username-btn'),
  usersList: getEl('#users-list'),
  usersCount: getEl('#users-count'),
  messagesContainer: getEl('#messages-container'),
  messagesList: getEl('#messages-list'),
  messageInput: getEl('#message-input'),
  messageForm: getEl('#message-form'),
  typingIndicator: getEl('#typing-indicator'),
  typingText: getEl('#typing-text'),
  connectionStatus: getEl('#connection-status'),
  unreadBadge: getEl('#unread-badge'),
  toggleThemeBtn: getEl('#toggle-theme-btn'),
  clearChatBtn: getEl('#clear-chat-btn'),
  mobileMenuBtn: getEl('#mobile-menu-btn'),
  sidebar: getEl('#sidebar'),
  sidebarOverlay: getEl('#sidebar-overlay'),
  editUsernameModal: getEl('#edit-username-modal'),
  editUsernameForm: getEl('#edit-username-form'),
  editUsernameInput: getEl('#edit-username-input'),
  cancelEditUsername: getEl('#cancel-edit-username'),
  reactionPicker: getEl('#reaction-picker')
};

console.log('[Chat] Elements loaded:', {
  joinScreen: !!elements.joinScreen,
  joinForm: !!elements.joinForm
});

// Initialization
function init() {
  console.log('[Chat] Initializing...');
  
  loadTheme();
  bindEvents();
  checkSavedUsername();
  
  console.log('[Chat] Init complete');
}

// Theme
function loadTheme() {
  var savedTheme = localStorage.getItem('chat-theme');
  if (savedTheme) {
    document.documentElement.setAttribute('data-theme', savedTheme);
  } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
}

function toggleTheme() {
  var currentTheme = document.documentElement.getAttribute('data-theme');
  var newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('chat-theme', newTheme);
}

function checkSavedUsername() {
  var savedUsername = localStorage.getItem('chat-username');
  if (savedUsername && elements.usernameInput) {
    elements.usernameInput.value = savedUsername;
  }
}

// Socket Connection
function connect() {
  console.log('[Chat] Connecting...');
  
  if (socket && socket.connected) {
    console.log('[Chat] Already connected');
    return;
  }

  socket = io({
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
  });

  socket.on('connect', function() {
    console.log('[Chat] Connected');
    isConnected = true;
    updateConnectionStatus(true);
  });

  socket.on('disconnect', function() {
    console.log('[Chat] Disconnected');
    isConnected = false;
    updateConnectionStatus(false);
  });

  socket.on('connect_error', function(error) {
    console.error('[Chat] Connection error:', error);
    isConnected = false;
    updateConnectionStatus(false);
  });

  socket.on('reconnect', function() {
    console.log('[Chat] Reconnected');
    isConnected = true;
    updateConnectionStatus(true);
    if (currentUser) {
      socket.emit('join', currentUser.username, function(response) {
        if (response.success) {
          handleJoined(response);
        }
      });
    }
  });

  // Chat events
  socket.on('joined', handleJoined);
  socket.on('userJoined', handleUserJoined);
  socket.on('userLeft', handleUserLeft);
  socket.on('newMessage', handleNewMessage);
  socket.on('systemMessage', handleSystemMessage);
  socket.on('messageEdited', handleMessageEdited);
  socket.on('messageDeleted', handleMessageDeleted);
  socket.on('messageReaction', handleMessageReaction);
  socket.on('userTyping', handleUserTyping);
  socket.on('userStoppedTyping', handleUserStoppedTyping);
  socket.on('chatCleared', handleChatCleared);
  socket.on('usersList', function(data) { users = data; updateUsersList(); });
  socket.on('error', function(data) { alert(data.error || 'An error occurred'); });
}

// Socket Event Handlers
function handleJoined(data) {
  console.log('[Chat] Joined:', data);
  
  currentUser = data.user;
  users = data.users || [];
  messages = data.messages || [];
  
  localStorage.setItem('chat-username', currentUser.username);
  
  updateCurrentUser();
  updateUsersList();
  renderMessages();
  showChatScreen();
  
  unreadCount = 0;
  updateUnreadBadge();
}

function handleUserJoined(data) {
  console.log('[Chat] User joined');
  users = data.users || [];
  updateUsersList();
}

function handleUserLeft(data) {
  console.log('[Chat] User left');
  users = data.users || [];
  updateUsersList();
}

function handleNewMessage(message) {
  console.log('[Chat] New message:', (message.content || message.text).substring(0, 30));
  
  // Don't add if we already added it locally
  var alreadyExists = messages.some(function(m) { return m.id === message.id; });
  if (!alreadyExists) {
    messages.push(message);
    renderMessage(message);
    scrollToBottom();
  }
  
  if (message.userId !== (currentUser && currentUser.id)) {
    playNotificationSound();
    if (!document.hasFocus()) {
      unreadCount++;
      updateUnreadBadge();
    }
  }
}

function handleSystemMessage(message) {
  messages.push(message);
  renderMessage(message);
  scrollToBottom();
}

function handleMessageEdited(message) {
  var index = messages.findIndex(function(m) { return m.id === message.id; });
  if (index !== -1) {
    messages[index] = message;
    updateMessageDOM(message);
  }
}

function handleMessageDeleted(data) {
  var index = messages.findIndex(function(m) { return m.id === data.messageId; });
  if (index !== -1) {
    messages.splice(index, 1);
    var el = getEl('[data-message-id="' + data.messageId + '"]');
    if (el) el.remove();
  }
}

function handleMessageReaction(data) {
  var message = messages.find(function(m) { return m.id === data.messageId; });
  if (message) {
    message.reactions = data.reactions;
    updateReactionsDOM(data.messageId, data.reactions);
  }
}

function handleUserTyping(data) {
  showTypingIndicator(data.username);
}

function handleUserStoppedTyping() {
  hideTypingIndicator();
}

function handleChatCleared() {
  messages = [];
  if (elements.messagesList) elements.messagesList.innerHTML = '';
  addEmptyState();
}

// UI Updates
function showJoinScreen() {
  if (elements.joinScreen) elements.joinScreen.classList.add('active');
  if (elements.chatScreen) elements.chatScreen.classList.remove('active');
}

function showChatScreen() {
  console.log('[Chat] Showing chat screen');
  if (elements.joinScreen) elements.joinScreen.classList.remove('active');
  if (elements.chatScreen) elements.chatScreen.classList.add('active');
  if (elements.messageInput) elements.messageInput.focus();
}

function updateCurrentUser() {
  if (currentUser) {
    if (elements.currentUsername) elements.currentUsername.textContent = currentUser.username;
    if (elements.currentUserAvatar) elements.currentUserAvatar.textContent = currentUser.username.charAt(0).toUpperCase();
  }
}

function updateUsersList() {
  if (!elements.usersCount || !elements.usersList) return;
  
  elements.usersCount.textContent = users.length;
  
  elements.usersList.innerHTML = users.map(function(user) {
    return '<li class="user-item ' + (user.id === (currentUser && currentUser.id) ? 'is-you' : '') + '" data-id="' + user.id + '">' +
      '<div class="avatar">' + user.username.charAt(0).toUpperCase() + '</div>' +
      '<span class="username">' + escapeHtml(user.username) + (user.id === (currentUser && currentUser.id) ? ' (you)' : '') + '</span>' +
    '</li>';
  }).join('');
}

function updateConnectionStatus(connected) {
  var statusDot = elements.connectionStatus ? elements.connectionStatus.querySelector('.status-dot') : null;
  var statusText = elements.connectionStatus ? elements.connectionStatus.querySelector('.status-text') : null;
  
  if (statusDot && statusText) {
    statusDot.classList.toggle('connected', connected);
    statusDot.classList.toggle('disconnected', !connected);
    statusText.textContent = connected ? 'Connected' : 'Disconnected';
  }
}

function updateUnreadBadge() {
  if (!elements.unreadBadge) return;
  
  if (unreadCount > 0) {
    elements.unreadBadge.textContent = unreadCount > 99 ? '99+' : unreadCount;
    elements.unreadBadge.classList.add('show');
  } else {
    elements.unreadBadge.classList.remove('show');
  }
}

// Message Rendering
function renderMessages() {
  if (messages.length === 0) {
    if (elements.messagesList) elements.messagesList.innerHTML = '';
    addEmptyState();
    return;
  }

  if (elements.messagesList) {
    elements.messagesList.innerHTML = messages.map(createMessageHTML).join('');
  }
  scrollToBottom();
}

function renderMessage(message) {
  var existingEl = getEl('[data-message-id="' + message.id + '"]');
  if (existingEl) {
    existingEl.outerHTML = createMessageHTML(message);
  } else {
    var emptyState = getEl('.empty-state');
    if (emptyState) emptyState.remove();
    
    if (elements.messagesList) {
      elements.messagesList.insertAdjacentHTML('beforeend', createMessageHTML(message));
    }
  }
}

function updateMessageDOM(message) {
  var el = getEl('[data-message-id="' + message.id + '"]');
  if (el) {
    el.outerHTML = createMessageHTML(message);
  }
}

function updateReactionsDOM(messageId, reactions) {
  var el = getEl('[data-message-id="' + messageId + '"] .reactions');
  if (el) {
    el.outerHTML = createReactionsHTML(reactions);
  }
}

function addEmptyState() {
  if (elements.messagesList) {
    elements.messagesList.innerHTML = '<div class="empty-state">' +
      '<div class="avatar-large">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
          '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>' +
        '</svg>' +
      '</div>' +
      '<h3>No messages yet</h3>' +
      '<p>Be the first to say something!</p>' +
    '</div>';
  }
}

function createMessageHTML(message) {
  if (message.type === 'system') {
    return '<div class="message system" data-message-id="' + message.id + '">' +
      '<div class="message-bubble">' + escapeHtml(message.text) + '</div>' +
    '</div>';
  }

  var isOwn = message.userId === (currentUser && currentUser.id);
  var timestamp = formatTime(message.timestamp);
  var reactions = message.reactions || {};
  var reactionsHTML = createReactionsHTML(reactions);
  var messageActionsHTML = isOwn ? createMessageActionsHTML(message.id) : '';
  
  return '<div class="message ' + (isOwn ? 'is-own' : '') + '" data-message-id="' + message.id + '">' +
    '<div class="avatar">' + message.username.charAt(0).toUpperCase() + '</div>' +
    '<div class="message-content">' +
      '<div class="message-header">' +
        '<span class="username">' + escapeHtml(message.username) + '</span>' +
        '<span class="timestamp">' + timestamp + (message.edited ? ' (edited)' : '') + '</span>' +
      '</div>' +
      '<div class="message-bubble ' + (message.edited ? 'edited' : '') + '">' + escapeHtml(message.content) + '</div>' +
      reactionsHTML +
      messageActionsHTML +
    '</div>' +
  '</div>';
}

function createReactionsHTML(reactions) {
  var keys = Object.keys(reactions);
  if (keys.length === 0) return '';
  
  return '<div class="reactions">' + 
    keys.map(function(emoji) { 
      return '<span class="reaction" data-reaction="' + emoji + '">' + emoji + '</span>'; 
    }).join('') +
  '</div>';
}

function createMessageActionsHTML(messageId) {
  return '<div class="message-actions">' +
    '<button class="message-action-btn edit-btn" data-id="' + messageId + '" title="Edit">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>' +
        '<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>' +
      '</svg>' +
    '</button>' +
    '<button class="message-action-btn delete-btn" data-id="' + messageId + '" title="Delete">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<polyline points="3 6 5 6 21 6"></polyline>' +
        '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>' +
      '</svg>' +
    '</button>' +
    '<button class="message-action-btn react-btn" data-id="' + messageId + '" title="React">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<circle cx="12" cy="12" r="10"></circle>' +
        '<path d="M8 14s1.5 2 4 2 4-2 4-2"></path>' +
      '</svg>' +
    '</button>' +
  '</div>';
}

// Typing
function showTypingIndicator(username) {
  if (!elements.typingIndicator || !elements.typingText) return;
  
  elements.typingText.textContent = username + ' is typing';
  elements.typingIndicator.classList.add('show');
  
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(hideTypingIndicator, 3000);
}

function hideTypingIndicator() {
  if (elements.typingIndicator) elements.typingIndicator.classList.remove('show');
}

// Scrolling
function scrollToBottom() {
  if (elements.messagesContainer) {
    elements.messagesContainer.scrollTop = elements.messagesContainer.scrollHeight;
  }
}

// Sound
function playNotificationSound() {
  try {
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    osc.frequency.value = 800;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
    
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.15);
  } catch (e) {
    // Ignore audio errors
  }
}

// Event Bindings
function bindEvents() {
  console.log('[Chat] Binding events...');
  
  if (elements.joinForm) {
    elements.joinForm.addEventListener('submit', handleJoinSubmit);
  } else {
    console.error('[Chat] ERROR: joinForm not found!');
  }
  
  if (elements.messageForm) {
    elements.messageForm.addEventListener('submit', handleMessageSubmit);
  }
  
  if (elements.messageInput) {
    elements.messageInput.addEventListener('input', handleMessageInput);
    elements.messageInput.addEventListener('keydown', handleMessageKeydown);
  }
  
  if (elements.toggleThemeBtn) {
    elements.toggleThemeBtn.addEventListener('click', toggleTheme);
  }
  
  if (elements.clearChatBtn) {
    elements.clearChatBtn.addEventListener('click', handleClearChat);
  }
  
  if (elements.mobileMenuBtn) {
    elements.mobileMenuBtn.addEventListener('click', toggleSidebar);
  }
  
  if (elements.sidebarOverlay) {
    elements.sidebarOverlay.addEventListener('click', toggleSidebar);
  }
  
  if (elements.editUsernameBtn) {
    elements.editUsernameBtn.addEventListener('click', function() {
      elements.editUsernameInput.value = currentUser ? currentUser.username : '';
      elements.editUsernameModal.classList.add('show');
      elements.editUsernameInput.focus();
    });
  }
  
  if (elements.cancelEditUsername) {
    elements.cancelEditUsername.addEventListener('click', function() {
      elements.editUsernameModal.classList.remove('show');
    });
  }
  
  if (elements.editUsernameForm) {
    elements.editUsernameForm.addEventListener('submit', handleEditUsername);
  }
  
  if (elements.editUsernameModal) {
    var backdrop = elements.editUsernameModal.querySelector('.modal-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function() {
        elements.editUsernameModal.classList.remove('show');
      });
    }
  }
  
  if (elements.messagesList) {
    elements.messagesList.addEventListener('click', handleMessageAction);
  }
  
  if (elements.reactionPicker) {
    elements.reactionPicker.addEventListener('click', handleReactionClick);
  }
  
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.reaction-picker') && !e.target.closest('.react-btn')) {
      hideReactionPicker();
    }
  });
  
  window.addEventListener('focus', function() {
    unreadCount = 0;
    updateUnreadBadge();
  });
}

// Event Handlers
function handleJoinSubmit(e) {
  e.preventDefault();
  console.log('[Chat] Join form submitted');
  
  var username = elements.usernameInput.value.trim();
  
  if (!username) {
    alert('Please enter a name');
    return;
  }
  
  connect();
  
  socket.emit('join', username, function(response) {
    console.log('[Chat] Join response:', response);
    if (response.success) {
      handleJoined(response);
    } else {
      alert(response.error || 'Failed to join');
    }
  });
}

function handleMessageSubmit(e) {
  e.preventDefault();
  var content = elements.messageInput.value.trim();
  
  if (!content || !socket || !isConnected) return;
  
  socket.emit('message', content, function(response) {
    if (response.success) {
      elements.messageInput.value = '';
      socket.emit('stopTyping');
    } else {
      alert(response.error || 'Failed to send');
    }
  });
}

function handleMessageInput() {
  if (!socket || !isConnected) return;
  
  socket.emit('typing');
  
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(function() {
    socket.emit('stopTyping');
  }, 2000);
}

function handleMessageKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleMessageSubmit(e);
  }
}

function handleEditUsername(e) {
  e.preventDefault();
  var newUsername = elements.editUsernameInput.value.trim();
  
  if (!newUsername) {
    alert('Please enter a name');
    return;
  }
  
  currentUser.username = newUsername;
  localStorage.setItem('chat-username', newUsername);
  updateCurrentUser();
  updateUsersList();
  
  elements.editUsernameModal.classList.remove('show');
}

function handleClearChat() {
  if (!socket || !isConnected) return;
  
  if (confirm('Clear all messages?')) {
    socket.emit('clearChat', function(response) {
      if (response.success) {
        messages = [];
        if (elements.messagesList) elements.messagesList.innerHTML = '';
        addEmptyState();
      }
    });
  }
}

function toggleSidebar() {
  if (elements.sidebar) elements.sidebar.classList.toggle('open');
  if (elements.sidebarOverlay) elements.sidebarOverlay.classList.toggle('show');
}

function handleMessageAction(e) {
  var actionBtn = e.target.closest('.message-action-btn');
  if (!actionBtn) return;
  
  var messageId = actionBtn.dataset.id;
  var message = messages.find(function(m) { return m.id === messageId; });
  if (!message) return;
  
  if (actionBtn.classList.contains('edit-btn')) {
    handleEditMessage(message);
  } else if (actionBtn.classList.contains('delete-btn')) {
    handleDeleteMessage(messageId);
  } else if (actionBtn.classList.contains('react-btn')) {
    showReactionPicker(actionBtn, messageId);
  }
}

function handleEditMessage(message) {
  var newContent = prompt('Edit your message:', message.content);
  if (newContent && newContent.trim() !== message.content) {
    socket.emit('edit', { messageId: message.id, newContent: newContent.trim() }, function(response) {
      if (!response.success) {
        alert('Failed to edit message');
      }
    });
  }
}

function handleDeleteMessage(messageId) {
  if (confirm('Delete this message?')) {
    socket.emit('delete', messageId, function(response) {
      if (!response.success) {
        alert('Failed to delete message');
      }
    });
  }
}

function showReactionPicker(button, messageId) {
  selectedMessageId = messageId;
  var rect = button.getBoundingClientRect();
  
  elements.reactionPicker.style.top = (rect.top - 50) + 'px';
  elements.reactionPicker.style.left = (rect.left - 50) + 'px';
  elements.reactionPicker.classList.add('show');
}

function hideReactionPicker() {
  if (elements.reactionPicker) elements.reactionPicker.classList.remove('show');
  selectedMessageId = null;
}

function handleReactionClick(e) {
  var btn = e.target.closest('.reaction-btn');
  if (!btn || !selectedMessageId) return;
  
  var reaction = btn.dataset.reaction;
  socket.emit('react', { messageId: selectedMessageId, reaction }, function(response) {
    // Handle response
  });
  hideReactionPicker();
}

// Utilities
function escapeHtml(text) {
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatTime(timestamp) {
  var date = new Date(timestamp);
  var now = new Date();
  
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  
  var yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  
  if (date.toDateString() === yesterday.toDateString()) {
    return 'Yesterday ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + 
         date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Start
console.log('[Chat] Starting...');
document.addEventListener('DOMContentLoaded', function() {
  console.log('[Chat] DOM loaded');
  init();
});
