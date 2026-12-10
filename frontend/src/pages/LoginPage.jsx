import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendOtp, verifyOtp, signup } from '../api/auth';
import Button from '../components/Button';
import FormField from '../components/FormField';
import { setToken, setUser } from '../api/client';

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' or 'signup'
  const [loginMethod, setLoginMethod] = useState('email'); // phone OTP is disabled until an SMS provider is configured
  const [step, setStep] = useState('input'); // 'input' or 'otp'
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Signup fields
  const [name, setName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    
    const payload = loginMethod === 'phone' 
      ? { phoneNumber } 
      : { email };
    
    try {
      await sendOtp(payload);
      setStep('otp');
    } catch (err) {
      const errorMessage = err.response?.data?.message || 'Failed to send OTP';
      setError(errorMessage);
      
      // If user not found, suggest signup
      if (err.response?.data?.requireSignup) {
        setTimeout(() => {
          if (window.confirm('User not found. Would you like to sign up?')) {
            setMode('signup');
            setStep('input');
          }
        }, 100);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (loading || resendingOtp) return;

    setError('');
    setNotice('');
    setResendingOtp(true);
    const payload = loginMethod === 'phone' ? { phoneNumber } : { email };
    try {
      await sendOtp(payload);
      setOtp('');
      setNotice(`A new code was sent to ${loginMethod === 'phone' ? phoneNumber : email}. The previous code is no longer valid.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend OTP');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    
    // Prevent double submission
    if (loading || resendingOtp) return;
    
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const payload = loginMethod === 'phone'
        ? { phoneNumber, otp }
        : { email, otp };
      const data = await verifyOtp(payload); // verifyOtp already returns data, no destructuring needed
      if (data?.token) {
        setToken(data.token);
      }
      if (data?.user) {
        setUser(data.user);
        // Clear OTP field
        setOtp('');
        
        // Redirect based on user role
        let redirectPath = '/dashboard';
        let roleName = 'Customer';
        
        if (data.user.role === 'admin') {
          redirectPath = '/admin';
          roleName = 'Admin';
        } else if (data.user.role === 'executive') {
          redirectPath = '/executive/dashboard';
          roleName = 'Executive';
        }
        
        navigate(redirectPath);
        
        // Show success message after navigation
        setTimeout(() => {
          alert(`✅ Login Successful! Welcome ${roleName}: ${data.user.name || data.user.email || data.user.phoneNumber}!`);
        }, 100);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to verify OTP');
      setLoading(false);
    }
    // Don't set loading to false on success to prevent double submission
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // Note: address removed from signup payload per requirements
      await signup({ name, phoneNumber, email: signupEmail });
      setEmail(signupEmail);
      setLoginMethod('email');
      setMode('login');
      setStep('input');
      
      // Phone OTP is unavailable until an SMS provider is configured.
      try {
        await sendOtp({ email: signupEmail });
        
        // Show success message
        alert(
          '✅ Account created successfully!\n\n' +
          'A login code has been sent to your email address.'
        );
      } catch (otpErr) {
        setError('Account created but failed to send OTP. Please try logging in.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to sign up');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-2 text-gray-900">
            {mode === 'login' ? 'Welcome Back' : 'Create Account'}
          </h1>
          <p className="text-gray-600">
            {mode === 'login' ? 'Sign in to continue' : 'Sign up to get started'}
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-3xl p-8 shadow-lg">
          {/* Mode Toggle */}
          <div className="flex gap-2 mb-6 p-1 bg-gray-100 rounded-xl">
            <button
              onClick={() => {
                setMode('login');
                setStep('input');
                setError('');
              }}
              className={`flex-1 py-2 rounded-lg font-medium transition-all ${
                mode === 'login'
                  ? 'bg-emerald-500 text-white'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Login
            </button>
            <button
              onClick={() => {
                setMode('signup');
                setStep('input');
                setError('');
              }}
              className={`flex-1 py-2 rounded-lg font-medium transition-all ${
                mode === 'signup'
                  ? 'bg-emerald-500 text-white'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
              {error}
            </div>
          )}

          {mode === 'signup' ? (
            <form onSubmit={handleSignup} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">Full Name</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="John Doe"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">Email</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  type="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  required
                  placeholder="john@example.com"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">Phone Number</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  required
                  placeholder="1234567890"
                />
              </div>
              {/* Address removed from signup UI and payload */}
              <Button type="submit" disabled={loading} className="w-full bg-emerald-500 hover:bg-emerald-600">
                {loading ? 'Creating Account...' : 'Sign Up'}
              </Button>
            </form>
          ) : (
            <>
              {step === 'input' ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  {loginMethod === 'phone' ? (
                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-gray-900">Phone Number</label>
                      <input
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        required
                        placeholder="1234567890"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-gray-900">Email</label>
                      <input
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        placeholder="john@example.com"
                      />
                    </div>
                  )}
                  <Button type="submit" disabled={loading} className="w-full bg-emerald-500 hover:bg-emerald-600">
                    {loading ? 'Sending...' : 'Send OTP'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-gray-900">Enter OTP</label>
                    <p className="text-sm text-gray-600">
                      OTP sent to {loginMethod === 'phone' ? phoneNumber : email}
                    </p>
                    <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                      Check Spam/Junk if you don’t receive your code. Still missing? Select <strong>Resend OTP</strong> to get a new one.
                    </p>
                    {notice && <p role="status" aria-live="polite" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
                    <input
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      required
                      placeholder="123456"
                    />
                  </div>
                  <Button type="submit" disabled={loading || resendingOtp} className="w-full bg-emerald-500 hover:bg-emerald-600">
                    {loading ? 'Verifying...' : 'Verify OTP'}
                  </Button>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={loading || resendingOtp}
                    className="w-full text-center text-sm font-medium text-emerald-700 hover:text-emerald-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    {resendingOtp ? 'Sending new OTP…' : 'Resend OTP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('input');
                      setOtp('');
                      setError('');
                      setNotice('');
                    }}
                    className="w-full text-center text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                  >
                    ← Back to {loginMethod === 'phone' ? 'Phone Number' : 'Email'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
