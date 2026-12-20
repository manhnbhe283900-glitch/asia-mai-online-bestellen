Unicode true
Target amd64-unicode
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
SetDatablockOptimize on
Name "ASIA MAI Print Service"
OutFile "${TARGET_FILE}"
InstallDir "$LOCALAPPDATA\Programs\AsiaMaiPrint"
BrandingText "ASIA MAI  ·  Print Service  ·  Windows x64"
VIProductVersion "2.3.0.0"
VIAddVersionKey "ProductName" "ASIA MAI Print Service"
VIAddVersionKey "FileDescription" "ASIA MAI Print Service Setup x64"
VIAddVersionKey "FileVersion" "2.3.0"
VIAddVersionKey "LegalCopyright" "ASIA MAI"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AsiaMaiPrint"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "ASIA MAI  ·  Máy in Bon"
!define MUI_WELCOMEPAGE_TEXT "Cài Print Service cho tài khoản Windows này. Máy cần có Microsoft Edge và driver máy in.$\r$\n$\r$\nNâng cấp tại chỗ: dừng Print Service và đóng cửa sổ cũ trước. Không gỡ bản cũ. Giữ nguyên máy in, khóa, tự khởi động và hàng đợi. Sau khi cài, bấm Chạy.$\r$\n$\r$\nBei einem Update zuerst den Druckdienst stoppen. Nach der Installation können Sie im Fenster auf Deutsch wechseln."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenSettings
!define MUI_FINISHPAGE_RUN_TEXT "Mở cài đặt máy in  /  Drucker einrichten"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

!macro ensureStopped
  IfFileExists "$INSTDIR\setup_ui.py" 0 done
  IfFileExists "$INSTDIR\python.exe" 0 done
  nsExec::ExecToStack '"$INSTDIR\python.exe" -B "$INSTDIR\setup_ui.py" --check'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "Hãy dừng Print Service và đóng cửa sổ cài đặt trước. / Bitte Druckdienst beenden und Fenster schließen." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  done:
!macroend

Function OpenSettings
  SetOutPath "$INSTDIR"
  Exec '"$INSTDIR\pythonw.exe" -B "$INSTDIR\setup_ui.py"'
FunctionEnd

Section
  SetShellVarContext current
  SetRegView 64
  !insertmacro ensureStopped
  IfFileExists "$INSTDIR\python.exe" 0 backupDone
  InitPluginsDir
  File "/oname=$PLUGINSDIR\backup_before_update.py" "backup_before_update.py"
  nsExec::ExecToStack '"$INSTDIR\python.exe" -I -B "$PLUGINSDIR\backup_before_update.py"'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "Không thể sao lưu. Chưa cập nhật. / Sicherung fehlgeschlagen. Kein Update." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  backupDone:
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\ASIA MAI"
  CreateShortcut "$DESKTOP\ASIA MAI Print.lnk" "$INSTDIR\pythonw.exe" '-B "$INSTDIR\setup_ui.py"' "$SYSDIR\shell32.dll" 16
  CreateShortcut "$SMPROGRAMS\ASIA MAI\ASIA MAI Print.lnk" "$INSTDIR\pythonw.exe" '-B "$INSTDIR\setup_ui.py"' "$SYSDIR\shell32.dll" 16
  CreateShortcut "$SMPROGRAMS\ASIA MAI\Status.lnk" "$INSTDIR\Status.cmd"
  CreateShortcut "$SMPROGRAMS\ASIA MAI\Beenden.lnk" "$INSTDIR\Beenden.cmd"
  CreateShortcut "$SMPROGRAMS\ASIA MAI\Abbrechen.lnk" "$INSTDIR\Abbrechen.cmd"
  CreateShortcut "$SMPROGRAMS\ASIA MAI\Hướng dẫn.lnk" "$INSTDIR\Huong-dan.txt"
  CreateShortcut "$SMPROGRAMS\ASIA MAI\Anleitung.lnk" "$INSTDIR\Anleitung.txt"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "ASIA MAI Print Service"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "2.3.0"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  SetOutPath "$INSTDIR"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  !insertmacro ensureStopped
  Delete "$DESKTOP\ASIA MAI Print.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\ASIA MAI Print.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\Status.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\Beenden.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\Abbrechen.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\Hướng dẫn.lnk"
  Delete "$SMPROGRAMS\ASIA MAI\Anleitung.lnk"
  RMDir "$SMPROGRAMS\ASIA MAI"
  Delete "$SMSTARTUP\ASIA MAI Bon-Drucker.lnk"
  DeleteRegKey HKCU "${APPKEY}"
  !include "${CLEANUP}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
