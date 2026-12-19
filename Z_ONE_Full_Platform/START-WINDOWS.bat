@echo off
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env
  echo تم إنشاء ملف .env. افتحه وضع كلمة مرور الإدارة وبيانات الدفع الحقيقية ثم شغّل الملف مرة أخرى.
  pause
  exit /b
)
node -v >nul 2>&1
if errorlevel 1 (
  echo يجب تثبيت Node.js 18 أو أحدث أولاً.
  pause
  exit /b
)
npm start
pause
