document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const user = document.getElementById('username').value;
  const pass = document.getElementById('password').value;
  const errorMsg = document.getElementById('errorMsg');
  
  errorMsg.textContent = 'Authenticating...';
  
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user, password: pass })
    });
    
    const data = await res.json();
    if (data.success) {
      // Save session and patient list
      localStorage.setItem('caretaker_token', data.token);
      localStorage.setItem('caretaker_patients', JSON.stringify(data.patients));
      // Load first patient context by default
      localStorage.setItem('current_patient_id', data.patients[0].id);
      
      window.location.href = '/index.html'; // Go to dashboard
    } else {
      errorMsg.textContent = data.error || 'Login failed.';
    }
  } catch (err) {
    errorMsg.textContent = 'Server connection failed.';
  }
});
