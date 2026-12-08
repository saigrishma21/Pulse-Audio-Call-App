# Pulse – Audio Call Application

## Overview
Pulse is an audio-call application that allows users to connect with listeners through paid audio sessions. Users can log in using OTP authentication, add money to their wallet, and start calls at ₹1 per started minute.

## Technologies Used

### Backend
- Node.js
- Express.js
- TypeScript
- SQLite
- Better-SQLite3

### Frontend
- React Native
- Expo
- TypeScript
- Axios

## Features
- OTP-based user authentication
- Wallet balance management
- Mock wallet top-up
- Listener selection
- Audio call session management
- ₹1 per started minute billing
- 15-second heartbeat requests
- Automatic call termination when funds are insufficient
- Call history API

## Project Structure

Pulse_Audio_Call_App/
- backend/
  - src/
    - server.ts
    - database.ts
  - test-billing.ps1
- mobile/
  - src/
    - app/
      - index.tsx

## Running the Backend

```bash
cd backend
npm install
npm run dev
```

Backend URL: http://localhost:5000

## Running the Mobile Application

```bash
cd mobile
npm install
npm run web
```

## Billing
The application charges ₹1 for each started minute. The backend manages wallet deductions and call status.

## Development Notes
OTP delivery and wallet top-ups are mocked for development. Actual audio transmission and production payment integration are not yet implemented.
