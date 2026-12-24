; Noot used to be called Noot Next. After Noot is installed, an installed Noot Next is removed
; quietly. Its uninstaller keeps the app data unless asked, and Noot copies the notes over on
; its first start. Noot's Start menu shortcut is in a Fizz folder, so Noot 1.x keeps its own.

!define NOOT_NEXT_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Noot Next"

!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $R0 HKCU "${NOOT_NEXT_KEY}" "InstallLocation"
  ; The location is stored in quotes.
  StrCpy $R1 $R0 1
  ${If} $R1 == '"'
    StrCpy $R0 $R0 -1 1
  ${EndIf}
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\uninstall.exe"
    DetailPrint "Removing Noot Next"
    ; _?= runs the uninstaller in place, so ExecWait waits for it to finish.
    ExecWait '"$R0\uninstall.exe" /S _?=$R0'
    Delete "$R0\uninstall.exe"
    RMDir "$R0"
  ${EndIf}
!macroend
