========================================================================
Instax Mini Evo & Mini Evo 2 — Windows 10/11 Offline Desktop Suite
========================================================================
100% Offline • Zero Cloud • Zero Accounts • Direct Bluetooth LE (WinRT)

HOW TO RUN ON WINDOWS 10 / 11:
------------------------------
1. Mini-Evo-Printer.vbs (Recommended — Zero-Install!)
   Double-click in File Explorer. Opens immediately in a borderless native
   desktop window using Windows 10/11's built-in Microsoft Edge engine and
   native WinRT Bluetooth Low Energy stack. No Python required!

2. Windows-Run.bat (Native Python Tkinter Desktop Studio)
   Double-click to launch MiniEvoPrinterGUI.pyw (auto-installs bleak & pillow
   if Python 3 is installed, or falls back to Mini-Evo-Printer.bat).

3. Start-iPhone-WiFi-Bridge.bat (Print from iPhone / iPad Safari!)
   Hosts Mini Evo Studio on your home Wi-Fi (http://192.168.x.x:8766) so you
   can pick photos on your iPhone in regular Safari while your Windows PC
   transmits over Bluetooth to your Mini Evo / Mini Evo 2!

4. Command-Line Engine (instax_evo.py):
   python instax_evo.py scan
   python instax_evo.py status
   python instax_evo.py print photo.jpg --film vivid
   python instax_evo.py print photo.jpg --dry-run
   python instax_evo.py sd-export photo.jpg --profile evo2_compat --zip

CAMERA PREPARATION (BEFORE FIRST CONNECT):
------------------------------------------
1. Turn OFF Bluetooth on your smartphone so it doesn't hold the camera lock.
2. On your Mini Evo / Mini Evo 2 LCD:
   Press [MENU / OK] -> [BLUETOOTH SETTINGS] -> [PAIRING REGISTRATION].
3. Click [Connect] in Mini Evo Studio!
