$base = "http://localhost:5000"
$phone = "+910000000001"

# Login
$otp = Invoke-RestMethod "$base/auth/otp/request" `
  -Method POST `
  -ContentType "application/json" `
  -Body (@{phone=$phone} | ConvertTo-Json)

$login = Invoke-RestMethod "$base/auth/otp/verify" `
  -Method POST `
  -ContentType "application/json" `
  -Body (@{phone=$phone;code=$otp.dev_otp} | ConvertTo-Json)

$headers = @{Authorization="Bearer $($login.token)"}

# Add ₹10
Invoke-RestMethod "$base/wallet/topups" `
  -Method POST `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"amount":10}' | Out-Null

# Start call
$call = Invoke-RestMethod "$base/calls/start" `
  -Method POST `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"listener_id":1}'

# Send heartbeat twice immediately
$first = Invoke-RestMethod "$base/calls/$($call.call_id)/heartbeat" `
  -Method POST -Headers $headers -ContentType "application/json" -Body '{}'

$second = Invoke-RestMethod "$base/calls/$($call.call_id)/heartbeat" `
  -Method POST -Headers $headers -ContentType "application/json" -Body '{}'

Write-Host "First heartbeat:"
$first | Format-List

Write-Host "Second heartbeat:"
$second | Format-List