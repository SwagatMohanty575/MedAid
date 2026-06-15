// ==========================================
// GLOBAL VARIABLES & INITIALIZATION
// ==========================================

const chatBox = document.getElementById("chatBox");
const userInput = document.getElementById("userInput");
const welcomeScreen = document.getElementById("welcomeScreen");
const loadingOverlay = document.getElementById("loadingOverlay");

let currentChatId = null;
let chatHistory = [];
let currentUser = null;

// API endpoint - change this to your backend URL
const API_URL = "http://127.0.0.1:5000";

// ==========================================
// AUTHENTICATION & USER MANAGEMENT
// ==========================================

// Check if user is logged in on page load
window.addEventListener('DOMContentLoaded', () => {
    checkAuth();
    loadChatHistory();
    loadUserProfile();
});

function checkAuth() {
    const user = localStorage.getItem('medaid_user');
    
    if (!user) {
        // Redirect to login if not authenticated
        if (!window.location.href.includes('login.html') && !window.location.href.includes('register.html')) {
            window.location.href = 'login.html';
        }
    } else {
        currentUser = JSON.parse(user);
        displayUserProfile();
    }
}

function loadUserProfile() {
    const user = localStorage.getItem('medaid_user');
    if (user) {
        currentUser = JSON.parse(user);
        displayUserProfile();
    }
}

function displayUserProfile() {
    if (!currentUser) return;
    
    document.getElementById('userName').textContent = currentUser.name || 'Guest User';
    document.getElementById('userEmail').textContent = currentUser.email || 'Not logged in';
    document.getElementById('userAge').textContent = currentUser.age || '--';
    document.getElementById('userHeight').textContent = currentUser.height ? `${currentUser.height} cm` : '--';
    document.getElementById('userWeight').textContent = currentUser.weight ? `${currentUser.weight} kg` : '--';
    document.getElementById('userPhone').textContent = currentUser.phone || '--';
}

function toggleProfile() {
    const details = document.getElementById('profileDetails');
    const toggle = document.getElementById('profileToggle');
    
    details.classList.toggle('active');
    toggle.classList.toggle('rotated');
}

function editProfile() {
    const modal = document.getElementById('profileModal');
    modal.classList.add('active');
    
    // Pre-fill form with current data
    if (currentUser) {
        document.getElementById('editName').value = currentUser.name || '';
        document.getElementById('editAge').value = currentUser.age || '';
        document.getElementById('editHeight').value = currentUser.height || '';
        document.getElementById('editWeight').value = currentUser.weight || '';
        document.getElementById('editPhone').value = currentUser.phone || '';
    }
}

function closeProfileModal() {
    const modal = document.getElementById('profileModal');
    modal.classList.remove('active');
}

function saveProfile() {
    const updatedUser = {
        ...currentUser,
        name: document.getElementById('editName').value,
        age: document.getElementById('editAge').value,
        height: document.getElementById('editHeight').value,
        weight: document.getElementById('editWeight').value,
        phone: document.getElementById('editPhone').value
    };
    
    localStorage.setItem('medaid_user', JSON.stringify(updatedUser));
    currentUser = updatedUser;
    displayUserProfile();
    closeProfileModal();
    
    showNotification('Profile updated successfully!', 'success');
}

function logout() {
    if (confirm('Are you sure you want to logout?')) {
        localStorage.removeItem('medaid_user');
        localStorage.removeItem('medaid_remember');
        window.location.href = 'login.html';
    }
}

// ==========================================
// CHAT FUNCTIONALITY
// ==========================================

function newChat() {
    currentChatId = generateChatId();
    chatBox.innerHTML = '';
    welcomeScreen.style.display = 'block';
    userInput.value = '';
    
    // Remove active class from all chat items
    document.querySelectorAll('.chat-item').forEach(item => {
        item.classList.remove('active');
    });
}

function generateChatId() {
    return 'chat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function appendMessage(text, className, isHTML = false) {
    // Hide welcome screen when first message is sent
    if (welcomeScreen) {
        welcomeScreen.style.display = 'none';
    }
    
    const messageDiv = document.createElement("div");
    messageDiv.className = `message ${className}`;
    
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.innerHTML = className === 'user' ? '<i class="fas fa-user"></i>' : '<i class="fas fa-robot"></i>';
    
    const content = document.createElement("div");
    content.className = "message-content";
    
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    
    if (isHTML) {
        bubble.innerHTML = text;
    } else {
        bubble.textContent = text;
    }
    
    const time = document.createElement("div");
    time.className = "message-time";
    time.textContent = getCurrentTime();
    
    content.appendChild(bubble);
    content.appendChild(time);
    
    messageDiv.appendChild(avatar);
    messageDiv.appendChild(content);
    
    chatBox.appendChild(messageDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
    
    return messageDiv;
}

function getCurrentTime() {
    const now = new Date();
    return now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

async function sendMessage() {
    const text = userInput.value.trim();
    
    if (!text) return;
    
    // Create new chat if none exists
    if (!currentChatId) {
        currentChatId = generateChatId();
    }
    
    // Add user message
    appendMessage(text, "user");
    userInput.value = "";
    autoResize(userInput);
    
    // Show loading
    showLoading();
    
    try {
        // Call backend API
        const response = await fetch(`${API_URL}/predict`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ 
                symptoms: text,
                top_k: 3
            })
        });
        
        if (!response.ok) {
            throw new Error('Network response was not ok');
        }
        
        const data = await response.json();
        
        // Hide loading
        hideLoading();
        
        // Display diagnosis card
        displayDiagnosisCard(data);
        
        // Save to chat history
        saveChatMessage(text, data);
        
    } catch (error) {
        hideLoading();
        console.error('Error:', error);
        
        // Show error message
        const errorHTML = `
            <div style="color: var(--danger); padding: 15px; background: rgba(255, 71, 87, 0.1); border-radius: 8px;">
                <i class="fas fa-exclamation-triangle"></i> 
                <strong>Error:</strong> Unable to connect to the server. Please make sure the backend is running.
            </div>
        `;
        appendMessage(errorHTML, "bot", true);
    }
}

function displayDiagnosisCard(data) {
    const disease = data.primary_disease || data.disease;
    const confidence = data.primary_confidence || data.confidence;
    const remedy = data.primary_remedy || data.remedy;
    const predictions = data.predictions || [];
    
    const cardHTML = `
        <div class="diagnosis-card">
            <div class="diagnosis-header">
                <div class="diagnosis-icon">
                    <i class="fas fa-stethoscope"></i>
                </div>
                <div class="diagnosis-title">
                    <h4>${disease}</h4>
                    <span class="confidence-badge">
                        ${(confidence * 100).toFixed(1)}% Confidence
                    </span>
                </div>
            </div>
            
            <div class="diagnosis-section">
                <h5><i class="fas fa-pills"></i> Recommended Home Remedies</h5>
                <ul class="remedy-list">
                    ${remedy.split(';').map(r => `
                        <li><i class="fas fa-check-circle"></i> ${r.trim()}</li>
                    `).join('')}
                </ul>
            </div>
            
            ${predictions.length > 1 ? `
            <div class="diagnosis-section">
                <h5><i class="fas fa-chart-line"></i> Alternative Possibilities</h5>
                <p>
                    ${predictions.slice(1, 3).map(p => 
                        `${p.disease} (${(p.confidence * 100).toFixed(1)}%)`
                    ).join(', ')}
                </p>
            </div>
            ` : ''}
            
            <div class="warning-box">
                <i class="fas fa-exclamation-triangle"></i>
                <p><strong>Important:</strong> This is an AI-based assessment. For serious symptoms or emergencies, please consult a healthcare professional immediately or call emergency services.</p>
            </div>
        </div>
    `;
    
    appendMessage(cardHTML, "bot", true);
}

function quickSuggestion(text) {
    userInput.value = text;
    sendMessage();
}

function handleKeyPress(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
}

function autoResize(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
}

function attachFile() {
    alert('File attachment feature coming soon!');
}

// ==========================================
// COMMON DISEASES QUICK ACCESS
// ==========================================

async function getDiseaseInfo(diseaseName) {
    // Show loading
    showLoading();
    
    // Create new chat
    if (!currentChatId) {
        currentChatId = generateChatId();
        chatBox.innerHTML = '';
        welcomeScreen.style.display = 'none';
    }
    
    // Add user message
    appendMessage(`Tell me about ${diseaseName}`, "user");
    
    try {
        // Call backend API
        const response = await fetch(`${API_URL}/remedy/${diseaseName}`, {
            method: "GET",
            headers: {
                "Content-Type": "application/json"
            }
        });
        
        if (!response.ok) {
            throw new Error('Disease information not found');
        }
        
        const data = await response.json();
        
        hideLoading();
        
        // Display disease info
        const infoHTML = `
            <div class="diagnosis-card">
                <div class="diagnosis-header">
                    <div class="diagnosis-icon">
                        <i class="fas fa-info-circle"></i>
                    </div>
                    <div class="diagnosis-title">
                        <h4>${data.disease || diseaseName}</h4>
                    </div>
                </div>
                
                <div class="diagnosis-section">
                    <h5><i class="fas fa-pills"></i> Home Remedies</h5>
                    <ul class="remedy-list">
                        ${data.remedy.split(';').map(r => `
                            <li><i class="fas fa-check-circle"></i> ${r.trim()}</li>
                        `).join('')}
                    </ul>
                </div>
                
                <div class="warning-box">
                    <i class="fas fa-info-circle"></i>
                    <p>These are general home remedies. Consult a doctor for proper diagnosis and treatment.</p>
                </div>
            </div>
        `;
        
        appendMessage(infoHTML, "bot", true);
        
        // Save to chat history
        saveChatMessage(`Tell me about ${diseaseName}`, data);
        
    } catch (error) {
        hideLoading();
        console.error('Error:', error);
        appendMessage(`Sorry, I couldn't find information about ${diseaseName}.`, "bot");
    }
}

// ==========================================
// CHAT HISTORY MANAGEMENT
// ==========================================

function loadChatHistory() {
    const saved = localStorage.getItem('medaid_chats');
    chatHistory = saved ? JSON.parse(saved) : [];
    renderChatHistory();
}

function saveChatMessage(userMessage, botResponse) {
    const chat = chatHistory.find(c => c.id === currentChatId);
    
    if (chat) {
        // Update existing chat
        chat.messages.push({
            user: userMessage,
            bot: botResponse,
            timestamp: Date.now()
        });
        chat.lastMessage = userMessage.substring(0, 50) + (userMessage.length > 50 ? '...' : '');
        chat.updatedAt = Date.now();
    } else {
        // Create new chat
        chatHistory.unshift({
            id: currentChatId,
            title: userMessage.substring(0, 30) + (userMessage.length > 30 ? '...' : ''),
            lastMessage: userMessage.substring(0, 50) + (userMessage.length > 50 ? '...' : ''),
            messages: [{
                user: userMessage,
                bot: botResponse,
                timestamp: Date.now()
            }],
            createdAt: Date.now(),
            updatedAt: Date.now()
        });
    }
    
    localStorage.setItem('medaid_chats', JSON.stringify(chatHistory));
    renderChatHistory();
}

function renderChatHistory() {
    const chatList = document.getElementById('chatList');
    
    if (chatHistory.length === 0) {
        chatList.innerHTML = '<li style="padding: 20px; text-align: center; color: var(--text-muted);">No chat history</li>';
        return;
    }
    
    chatList.innerHTML = chatHistory.map(chat => `
        <li class="chat-item ${chat.id === currentChatId ? 'active' : ''}" onclick="loadChat('${chat.id}')">
            <div class="chat-item-header">
                <span class="chat-item-title">${chat.title}</span>
                <span class="chat-item-date">${formatDate(chat.updatedAt)}</span>
            </div>
            <p class="chat-item-preview">${chat.lastMessage}</p>
            <button class="delete-chat-btn" onclick="event.stopPropagation(); deleteChat('${chat.id}')">
                <i class="fas fa-trash"></i>
            </button>
        </li>
    `).join('');
}

function loadChat(chatId) {
    const chat = chatHistory.find(c => c.id === chatId);
    if (!chat) return;
    
    currentChatId = chatId;
    chatBox.innerHTML = '';
    welcomeScreen.style.display = 'none';
    
    // Render all messages
    chat.messages.forEach(msg => {
        appendMessage(msg.user, 'user');
        
        if (msg.bot.primary_disease || msg.bot.disease) {
            displayDiagnosisCard(msg.bot);
        } else if (msg.bot.remedy) {
            const infoHTML = `
                <div class="diagnosis-card">
                    <div class="diagnosis-section">
                        <h5><i class="fas fa-pills"></i> Home Remedies</h5>
                        <ul class="remedy-list">
                            ${msg.bot.remedy.split(';').map(r => `
                                <li><i class="fas fa-check-circle"></i> ${r.trim()}</li>
                            `).join('')}
                        </ul>
                    </div>
                </div>
            `;
            appendMessage(infoHTML, 'bot', true);
        }
    });
    
    renderChatHistory();
}

function deleteChat(chatId) {
    if (!confirm('Delete this chat?')) return;
    
    chatHistory = chatHistory.filter(c => c.id !== chatId);
    localStorage.setItem('medaid_chats', JSON.stringify(chatHistory));
    
    if (currentChatId === chatId) {
        newChat();
    }
    
    renderChatHistory();
    showNotification('Chat deleted', 'success');
}

function clearAllHistory() {
    if (!confirm('Delete all chat history? This cannot be undone.')) return;
    
    chatHistory = [];
    localStorage.setItem('medaid_chats', JSON.stringify(chatHistory));
    renderChatHistory();
    newChat();
    showNotification('All chats deleted', 'success');
}

function searchChats() {
    const query = document.getElementById('searchHistory').value.toLowerCase();
    const items = document.querySelectorAll('.chat-item');
    
    items.forEach(item => {
        const title = item.querySelector('.chat-item-title').textContent.toLowerCase();
        const preview = item.querySelector('.chat-item-preview').textContent.toLowerCase();
        
        if (title.includes(query) || preview.includes(query)) {
            item.style.display = '';
        } else {
            item.style.display = 'none';
        }
    });
}

function formatDate(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (seconds < 60) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    
    const date = new Date(timestamp);
    return date.toLocaleDateString();
}

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

function showLoading() {
    loadingOverlay.classList.add('active');
}

function hideLoading() {
    loadingOverlay.classList.remove('active');
}

function showNotification(message, type = 'info') {
    // Simple notification - you can enhance this
    alert(message);
}

function toggleTheme() {
    // Theme toggle functionality - to be implemented
    alert('Theme toggle coming soon!');
}

function exportChat() {
    if (!currentChatId) {
        alert('No chat to export');
        return;
    }
    
    const chat = chatHistory.find(c => c.id === currentChatId);
    if (!chat) return;
    
    const content = chat.messages.map(msg => 
        `User: ${msg.user}\n\nMedAid: ${JSON.stringify(msg.bot, null, 2)}\n\n---\n\n`
    ).join('');
    
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medaid-chat-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    
    showNotification('Chat exported successfully!', 'success');
}