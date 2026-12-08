$base = "http://localhost:5000"
$phone = "+910000000001"

# Login
$otpResponse = Invoke-RestMethod "$base/auth/otp/request" `
  -Method POST `
  -ContentType "application/json" `
  -Body (@{phone=$phone} | ConvertTo-Json)

$login = Invoke-RestMethod "$base/auth/otp/verify" `
  -Method POST `
  -ContentType "application/json" `
  -Body (@{phone=$phone;code=$otpResponse.dev_otp} | ConvertTo-Json)

$headers = @{Authorization="Bearer $($login.token)"}

Write-Host "Login successful"

# Set wallet to ₹1 for zero-balance test
node -e "const D=require('better-sqlite3');const db=new D('./pulse.db');db.prepare('UPDATE wallets SET balance=1 WHERE user_id=1').run();db.close();"

# Start call
$call = Invoke-RestMethod "$base/calls/start" `
  -Method POST `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"listener_id":1}'

Write-Host "Call started. Call ID: $($call.call_id)"

# Simulate more than one minute elapsed
node -e "const D=require('better-sqlite3');const db=new D('./pulse.db');db.prepare('UPDATE calls SET start_time=? WHERE id=?').run(Date.now()-61000,$($call.call_id));db.close();"

# Heartbeat should automatically end the call
$result = Invoke-RestMethod "$base/calls/$($call.call_id)/heartbeat" `
  -Method POST `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{}'

Write-Host "Billing test result:"
$result | Format-List