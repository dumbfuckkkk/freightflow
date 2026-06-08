// AdminSpark - Vanilla JS for progressive enhancement

document.addEventListener('DOMContentLoaded', () => {
  // Auto-dismiss alerts after 5 seconds
  document.querySelectorAll('.alert').forEach(alert => {
    setTimeout(() => {
      alert.style.transition = 'opacity 0.3s ease';
      alert.style.opacity = '0';
      setTimeout(() => alert.remove(), 300);
    }, 5000);
  });

  // Confirm dialogs for delete forms
  document.querySelectorAll('form[data-confirm]').forEach(form => {
    form.addEventListener('submit', (e) => {
      const message = form.dataset.confirm || 'Are you sure?';
      if (!confirm(message)) {
        e.preventDefault();
      }
    });
  });

  // Image preview on file select
  document.querySelectorAll('input[type="file"][accept*="image"]').forEach(input => {
    input.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          let preview = document.getElementById(input.id + '-preview');
          if (!preview) {
            preview = document.createElement('img');
            preview.id = input.id + '-preview';
            preview.className = 'image-preview';
            preview.style.marginTop = '0.5rem';
            input.parentNode.appendChild(preview);
          }
          preview.src = event.target.result;
          preview.style.display = 'block';
        };
        reader.readAsDataURL(file);
      }
    });
  });

  // Form validation feedback
  document.querySelectorAll('input:invalid, select:invalid, textarea:invalid').forEach(field => {
    field.addEventListener('blur', () => {
      if (!field.validity.valid) {
        field.style.borderColor = 'var(--danger)';
      } else {
        field.style.borderColor = '';
      }
    });
  });

  // Search form auto-submit on change (optional enhancement)
  const searchInput = document.querySelector('.search-input');
  if (searchInput && window.location.pathname.includes('/admin/')) {
    let debounceTimer;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        // Optional: auto-submit search after typing stops
        // searchInput.form.submit();
      }, 500);
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    // Ctrl/Cmd + K to focus search
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      const searchInput = document.querySelector('.search-input');
      if (searchInput) {
        e.preventDefault();
        searchInput.focus();
      }
    }
    
    // Escape to clear search
    if (e.key === 'Escape') {
      const clearBtn = document.querySelector('.search-form a[href*="/admin/"]');
      if (clearBtn && document.activeElement === document.querySelector('.search-input')) {
        clearBtn.click();
      }
    }
  });

  // Table row click to edit (optional enhancement)
  document.querySelectorAll('.data-table tbody tr').forEach(row => {
    const editLink = row.querySelector('.actions-cell a[href*="/edit"]');
    if (editLink && !row.querySelector('.row-checkbox')) {
      row.style.cursor = 'pointer';
      row.addEventListener('click', (e) => {
        // Don't navigate if clicking on a button or link
        if (e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') {
          window.location.href = editLink.href;
        }
      });
    }
  });

  // Bulk action status update
  const updateBulkStatus = () => {
    const checked = document.querySelectorAll('.row-checkbox:checked').length;
    const statusEl = document.getElementById('bulkStatus');
    if (statusEl) {
      statusEl.textContent = checked > 0 ? `${checked} selected` : '';
    }
  };

  document.querySelectorAll('.row-checkbox').forEach(cb => {
    cb.addEventListener('change', updateBulkStatus);
  });

  // Refresh token silently before expiry
  const setupTokenRefresh = () => {
    // Refresh access token after 10 minutes (before 15 min expiry)
    setTimeout(async () => {
      try {
        const res = await fetch('/api/auth/refresh');
        if (!res.ok) {
          console.warn('Token refresh failed');
        }
      } catch (err) {
        console.error('Token refresh error:', err);
      }
    }, 10 * 60 * 1000);
  };

  // Only setup token refresh if we're on an authenticated page
  if (document.cookie.includes('accessToken')) {
    setupTokenRefresh();
  }
});

// Utility function for API calls with CSRF token
async function apiRequest(url, options = {}) {
  const csrfToken = document.querySelector('input[name="_csrf"]')?.value || 
                    document.querySelector('meta[name="csrf-token"]')?.content;
  
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  
  const res = await fetch(url, { ...options, headers });
  
  if (res.status === 401) {
    // Token expired, try to refresh
    const refreshRes = await fetch('/api/auth/refresh');
    if (refreshRes.ok) {
      // Retry original request
      return apiRequest(url, options);
    }
    window.location.href = '/admin/login';
    return;
  }
  
  return res;
}

// Export for use in other scripts
window.AdminSpark = { apiRequest };
