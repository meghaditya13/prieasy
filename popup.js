document.addEventListener("DOMContentLoaded", function() {
  console.log("[POPUP] Initializing Privacy Lens");
  feather.replace();
  
  // DOM Elements
  const domainEl = document.getElementById('domain');
  const riskBadgeEl = document.getElementById('risk-badge');
  const summaryContainer = document.getElementById('summary-container');
  const loadingEl = document.getElementById('loading');
  const errorEl = document.getElementById('error');
  const requestScanBtn = document.getElementById('request-scan');
  
  // Privacy metric elements
  const dataCollectValue = document.getElementById('data-collect-value');
  const dataShareValue = document.getElementById('data-share-value');
  const sensitiveValue = document.getElementById('sensitive-value');
  const rightsValue = document.getElementById('rights-value');
  const collectedDataEl = document.getElementById('collected-data');
  const sharingPartnersEl = document.getElementById('sharing-partners');
  const recommendationText = document.getElementById('recommendation-text');

  // Storage constants
  const STORAGE_THRESHOLD = 4.5 * 1024 * 1024; // 4.5MB
  let currentTabUrl = '';
  let currentDomain = '';

  // Initialize the popup
  init();
  
  async function init() {
    console.log("[POPUP] Initializing extension");
    showLoading();
    
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) {
        throw new Error('No active tab found');
      }
      
      // Get current tab URL and domain
      currentTabUrl = tab.url;
      const url = new URL(currentTabUrl);
      currentDomain = url.hostname.replace('www.', '');
      
      console.log("[POPUP] Current URL:", currentTabUrl);
      console.log("[POPUP] Current domain:", currentDomain);
      
      domainEl.textContent = currentDomain;
      await checkCache();
      
    } catch (error) {
      console.error("[POPUP] Initialization error:", error);
      showError();
    }
  }

  async function checkCache() {
    console.log("[POPUP] Checking cache for domain:", currentDomain);
    const storage = await chrome.storage.local.get(currentDomain);
    const cachedData = storage[currentDomain];
    
    if (cachedData) {
      console.log("[POPUP] Found cached data");
      console.log(cachedData.data)
      // Update last accessed time
      cachedData.lastAccessed = Date.now();
      await chrome.storage.local.set({[currentDomain]: cachedData});
      displaySummary(cachedData.data);
    } else {
      console.log("[POPUP] No cached data found, fetching from API");
      fetchSummary();
    }
  }

  async function fetchSummary() {
    console.log("[POPUP] Fetching summary from API");
    hideError();
    showLoading();
    
    try {
      if (!currentTabUrl) throw new Error('No active tab URL');
      
      console.log("[POPUP] Sending URL to API:", currentTabUrl);
      const response = await fetch('https://privyai.onrender.com/summarize', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url: currentTabUrl})
      });
      
      if (!response.ok) throw new Error(`API error: ${response.status}`);
      
      const data = await response.json();
      console.log("[POPUP] API response received:", data);
      
      await storeData(data);
      displaySummary(data);
      
    } catch (error) {
      console.error("[POPUP] Fetch error:", error);
      showError();
    }
  }

  async function storeData(data) {
    console.log("[POPUP] Storing data in cache");
    const newEntry = {
      data: data,
      lastAccessed: Date.now(),
      size: JSON.stringify(data).length
    };
    
    // Check storage capacity
    const bytesInUse = await chrome.storage.local.getBytesInUse();
    if (bytesInUse + newEntry.size > STORAGE_THRESHOLD) {
      console.log("[POPUP] Storage full, applying LRU cleanup");
      await applyLRUStrategy();
    }
    
    // Store new data
    await chrome.storage.local.set({[currentDomain]: newEntry});
  }

  async function applyLRUStrategy() {
    const storage = await chrome.storage.local.get(null);
    const entries = Object.entries(storage);
    
    // Sort by last accessed (oldest first)
    entries.sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
    
    // Remove oldest items until under threshold
    let bytesToRemove = 0;
    const keysToRemove = [];
    
    for (const [key, entry] of entries) {
      if (key === currentDomain) continue;
      
      keysToRemove.push(key);
      bytesToRemove += entry.size;
      
      const updatedBytes = await chrome.storage.local.getBytesInUse() - bytesToRemove;
      if (updatedBytes < STORAGE_THRESHOLD) break;
    }
    
    if (keysToRemove.length > 0) {
      console.log(`[POPUP] Removing ${keysToRemove.length} old items from cache`);
      await chrome.storage.local.remove(keysToRemove);
    }
  }

function displaySummary(data) {
    console.log("[POPUP] Displaying summary");
    
    // Hide loading, show content
    loadingEl.style.display = 'none';
    summaryContainer.style.display = 'block';
    
    // Set risk level - use data.display.risk_level
    const riskLevel = (data.summary.display?.risk_level || 'Unknown').toLowerCase();
    const riskText = riskLevel.charAt(0).toUpperCase() + riskLevel.slice(1);  
    
    riskBadgeEl.innerHTML = `<i data-feather="shield" width="14" height="14"></i><span>${riskText} Risk</span>`;
    riskBadgeEl.className = `risk-badge risk-${riskLevel}`;
    
    // Set privacy metrics
    const summary = data.summary || {};
    
    // Data Collection - use summary.summary.data.is_company_collecting_data
    const isCollecting = summary.summary?.data?.is_company_collecting_data || false;
    dataCollectValue.textContent = isCollecting ? 'Yes' : 'No';
    dataCollectValue.className = `card-value ${isCollecting ? 'no' : 'yes'}`;
    
    // Data Sharing - use summary.summary.data_sharing.do_they_share
    const isSharing = summary.summary?.data_sharing?.do_they_share || false;
    dataShareValue.textContent = isSharing ? 'Yes' : 'No';
    dataShareValue.className = `card-value ${isSharing ? 'no' : 'yes'}`;
    
    // Sensitive Access - use summary.summary.camera_mic_location_access
    const sensitive = summary.summary?.camera_mic_location_access || {};
    const sensitiveCount = [
        sensitive.camera || false,
        sensitive.microphone || false,
        sensitive.location || false
    ].filter(Boolean).length;
    
    sensitiveValue.textContent = sensitiveCount === 0 ? 'None' : 
                                sensitiveCount === 1 ? 'Limited' : 'Multiple';
    sensitiveValue.className = `card-value ${sensitiveCount === 0 ? 'yes' : 
                              sensitiveCount === 1 ? 'partial' : 'no'}`;
    
    // User Rights - use summary.summary.can_delete_account and summary.summary.gdpr_rights
    const hasDelete = summary.summary?.can_delete_account || false;
    const hasGDPR = summary.summary?.gdpr_rights || false;
    const rightsScore = (hasDelete ? 1 : 0) + (hasGDPR ? 1 : 0);
    
    rightsValue.textContent = rightsScore === 2 ? 'Strong' :
                             rightsScore === 1 ? 'Moderate' : 'Limited';
    rightsValue.className = `card-value ${rightsScore === 2 ? 'yes' : 
                            rightsScore === 1 ? 'partial' : 'no'}`;
    
    // Collected Data Types - use summary.summary.data.data_collected
    collectedDataEl.innerHTML = '';
    const collectedData = summary.summary?.data?.data_collected || [];
    
    if (collectedData.length > 0) {
        collectedData.forEach(item => {
            const icon = getDataIcon(item);
            const tag = document.createElement('div');
            tag.className = 'data-tag';
            tag.innerHTML = `<i data-feather="${icon}" width="12" height="12"></i> ${item}`;
            collectedDataEl.appendChild(tag);
        });
    } else {
        collectedDataEl.innerHTML = '<div class="data-tag">No data collected</div>';
    }
    
    // Sharing Partners - use summary.summary.data_sharing.whom_are_they_sharing
    sharingPartnersEl.innerHTML = '';
    const sharingPartners = summary.summary?.data_sharing?.whom_are_they_sharing || [];
    
    if (sharingPartners.length > 0) {
        sharingPartners.forEach(partner => {
            const tag = document.createElement('div');
            tag.className = 'data-tag';
            tag.innerHTML = partner;
            sharingPartnersEl.appendChild(tag);
        });
    } else {
        sharingPartnersEl.innerHTML = '<div class="data-tag">No sharing partners</div>';
    }
    
    // Recommendation - use data.display.recommendation
    const recommendation = data.summary.display?.recommendation || 
        'Based on our analysis of this site\'s privacy practices';
    recommendationText.textContent = recommendation;
    
    // Render feather icons
    feather.replace();
}

  // Helper to get appropriate icon for data type
  function getDataIcon(dataType) {
    const icons = {
      'email': 'mail',
      'name': 'user',
      'location': 'map-pin',
      'ip address': 'globe',
      'contacts': 'users',
      'browsing history': 'activity',
      'purchase history': 'shopping-cart',
      'payment info': 'credit-card',
      'demographics': 'bar-chart-2'
    };
    
    for (const [key, icon] of Object.entries(icons)) {
      if (dataType.toLowerCase().includes(key)) {
        return icon;
      }
    }
    
    return 'file-text';
  }

  function showError() {
    loadingEl.style.display = 'none';
    summaryContainer.style.display = 'none';
    errorEl.style.display = 'block';
    
    requestScanBtn.addEventListener('click', () => {
      errorEl.innerHTML = `
        <i data-feather="check-circle" width="24" height="24" style="margin-bottom:16px;color:#10B981"></i>
        <p>Analysis requested!</p>
        <div class="data-tag" style="margin-top:12px;background:#D1FAE5;color:#047857">
          We'll process this site soon
        </div>
      `;
      feather.replace();
    });
  }

  function showLoading() {
    summaryContainer.style.display = 'none';
    errorEl.style.display = 'none';
    loadingEl.style.display = 'block';
  }

  function hideError() {
    errorEl.style.display = 'none';
  }
});