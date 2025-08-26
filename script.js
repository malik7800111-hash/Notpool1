// ज़रूरी: यहाँ अपनी Firebase कॉन्फ़िगरेशन डालें
const firebaseConfig = {
    apiKey: "AIzaSyA4HviPGmix4dMUQeHVEN4XTPD_soVNDDw",
    authDomain: "notcoinpool-46727.firebaseapp.com",
    projectId: "notcoinpool-46727",
    storageBucket: "notcoinpool-46727.firebasestorage.app",
    messagingSenderId: "243647318186",
    appId: "1:243647318186"
};

// Firebase को शुरू करें
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

const tg = window.Telegram.WebApp;
tg.ready();

let currentUser = null;

// UI Elements
const balanceEl = document.getElementById('balance');
const adsCountEl = document.getElementById('adsCount');
const watchAdBtn = document.getElementById('watchAdBtn');
const tasksListEl = document.getElementById('tasks-list');
const referralLinkEl = document.getElementById('referralLink');
const copyRefLinkBtn = document.getElementById('copyRefLinkBtn');
const withdrawBtn = document.getElementById('withdrawBtn');

auth.onAuthStateChanged(async (user) => {
    if (user) {
        currentUser = user;
        const userRef = db.collection('users').doc(user.uid);
        const doc = await userRef.get();

        if (!doc.exists) {
            // नया यूज़र है
            await userRef.set({
                balance: 200, // शुरुआती बोनस
                adsWatchedToday: 0,
                lastAdWatchDate: new Date().toISOString().split('T')[0],
                completedTasks: [],
                referrer: getReferrerId()
            });
            updateBalance(200);
        } else {
            // पुराना यूज़र है
            const userData = doc.data();
            updateBalance(userData.balance);
            updateAdsCount(userData);
        }
        
        loadTasks();
        setupReferralLink(user.uid);

    } else {
        auth.signInAnonymously().catch(error => console.error("Anonymous sign-in failed:", error));
    }
});

function updateBalance(newBalance) {
    balanceEl.textContent = Math.floor(newBalance);
}

function updateAdsCount(userData) {
    const today = new Date().toISOString().split('T')[0];
    if (userData.lastAdWatchDate !== today) {
        // नया दिन है, ऐड काउंट रीसेट करें
        db.collection('users').doc(currentUser.uid).update({ adsWatchedToday: 0, lastAdWatchDate: today });
        adsCountEl.textContent = 20;
        watchAdBtn.disabled = false;
    } else {
        const remainingAds = 20 - userData.adsWatchedToday;
        adsCountEl.textContent = remainingAds;
        if (remainingAds <= 0) {
            watchAdBtn.disabled = true;
        }
    }
}

// Monetag Ads को यहाँ इंटीग्रेट करें
watchAdBtn.addEventListener('click', () => {
    // यहाँ Monetag का ऐड दिखाने वाला कोड आएगा।
    // उदाहरण: monetag.showRewardedAd();
    
    // सफल ऐड के बाद, यह फंक्शन कॉल होगा
    // यह सिर्फ़ एक उदाहरण है, आपको Monetag के हिसाब से इसे बदलना होगा
    onAdWatchedSuccessfully();
});

async function onAdWatchedSuccessfully() {
    const userRef = db.collection('users').doc(currentUser.uid);
    await db.runTransaction(async (transaction) => {
        const userDoc = await transaction.get(userRef);
        if (!userDoc.exists) return;

        const userData = userDoc.data();
        const today = new Date().toISOString().split('T')[0];

        if (userData.lastAdWatchDate !== today) {
             transaction.update(userRef, { adsWatchedToday: 1, lastAdWatchDate: today, balance: firebase.firestore.FieldValue.increment(1) });
        } else if (userData.adsWatchedToday < 20) {
            transaction.update(userRef, { 
                adsWatchedToday: firebase.firestore.FieldValue.increment(1),
                balance: firebase.firestore.FieldValue.increment(1) 
            });
        } else {
            tg.showAlert("You have watched all ads for today.");
            return;
        }
        
        // Referrer को 10% कमीशन दें
        if(userData.referrer) {
            const referrerRef = db.collection('users').doc(userData.referrer);
            transaction.update(referrerRef, { balance: firebase.firestore.FieldValue.increment(0.10) });
        }
    });

    const updatedDoc = await userRef.get();
    updateBalance(updatedDoc.data().balance);
    updateAdsCount(updatedDoc.data());
    tg.showAlert("You earned 1 Notcoin!");
}

async function loadTasks() {
    const userDoc = await db.collection('users').doc(currentUser.uid).get();
    const completedTasks = userDoc.data().completedTasks || [];
    
    db.collection('tasks').onSnapshot(snapshot => {
        tasksListEl.innerHTML = '';
        snapshot.forEach(doc => {
            const task = doc.data();
            const isCompleted = completedTasks.includes(doc.id);
            const taskEl = document.createElement('div');
            taskEl.className = 'task';
            taskEl.innerHTML = `
                <span>${task.name} (+${task.reward} NOT)</span>
                <button id="${doc.id}" ${isCompleted ? 'disabled' : ''}>${isCompleted ? 'Done' : 'Go'}</button>
            `;
            tasksListEl.appendChild(taskEl);

            if (!isCompleted) {
                document.getElementById(doc.id).addEventListener('click', () => completeTask(doc.id, task.link, task.reward));
            }
        });
    });
}

async function completeTask(taskId, taskLink, reward) {
    tg.openLink(taskLink);
    
    const userRef = db.collection('users').doc(currentUser.uid);
    await userRef.update({
        balance: firebase.firestore.FieldValue.increment(reward),
        completedTasks: firebase.firestore.FieldValue.arrayUnion(taskId)
    });
    
    tg.showAlert(`Task completed! You earned ${reward} Notcoin.`);
    const updatedDoc = await userRef.get();
    updateBalance(updatedDoc.data().balance);
}

function setupReferralLink(userId) {
    /     Notmix_bot को अपने बॉट के यूज़रनेम से बदलें
    const link = `https://t.me/YOUR_BOT_USERNAME?start=${userId}`;
    referralLinkEl.value = link;
}

copyRefLinkBtn.addEventListener('click', () => {
    referralLinkEl.select();
    document.execCommand('copy');
    tg.showAlert('Referral link copied!');
});

function getReferrerId() {
    const params = new URLSearchParams(window.location.search);
    return params.get('start') || null;
}

withdrawBtn.addEventListener('click', async () => {
    const binanceId = document.getElementById('binanceId').value;
    const amount = parseInt(document.getElementById('withdrawAmount').value);

    if (!binanceId || !amount || amount <= 0) {
        tg.showAlert('Please enter a valid Binance ID and amount.');
        return;
    }

    const userRef = db.collection('users').doc(currentUser.uid);
    const userDoc = await userRef.get();
    const currentBalance = userDoc.data().balance;

    if (amount > currentBalance) {
        tg.showAlert("You don't have enough balance.");
        return;
    }

    await db.collection('withdrawals').add({
        userId: currentUser.uid,
        binanceId: binanceId,
        amount: amount,
        status: 'pending',
        requestedAt: new Date()
    });
    
    await userRef.update({
        balance: firebase.firestore.FieldValue.increment(-amount)
    });
    
    updateBalance(currentBalance - amount);
    tg.showAlert('Withdrawal request submitted successfully!');
});