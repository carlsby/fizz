; Fizz-setup.exe: installs the Fizz apps you tick, by running each app's own installer.
; Each app is then installed, updated and uninstalled on its own; Fizz-setup leaves nothing behind.
;
; Built by the release workflow:
;   makensis /DVERSION=2026.12.25 /DNOOT=Noot-setup.exe /DBLOOP=Bloop-setup.exe /DPLOOF=Ploof-setup.exe fizz-setup.nsi
; An app whose define is missing is left out.

Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef OUT
  !define OUT "Fizz-setup.exe"
!endif

Name "Fizz"
OutFile "${OUT}"
; The apps install for the current user only, so no administrator rights are needed.
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
BrandingText "Fizz ${VERSION}"

VIProductVersion "0.0.0.0"
VIAddVersionKey "ProductName" "Fizz"
VIAddVersionKey "FileDescription" "Installs the Fizz apps"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "fizz.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Swedish"

LangString WelcomeTitle ${LANG_ENGLISH} "Install Fizz"
LangString WelcomeTitle ${LANG_SWEDISH} "Installera Fizz"
LangString WelcomeText ${LANG_ENGLISH} "Tick the apps you want on the next page. Each app is installed on its own, tells you when an update is out, and is uninstalled under Installed apps in Windows.$\r$\n$\r$\nEverything runs on your own computer. There are no accounts and no telemetry."
LangString WelcomeText ${LANG_SWEDISH} "Kryssa i de appar du vill ha på nästa sida. Varje app installeras för sig, säger till när det finns en uppdatering och avinstalleras under Installerade appar i Windows.$\r$\n$\r$\nAllt körs på din egen dator. Det finns inga konton och ingen telemetri."
LangString DescNoot ${LANG_ENGLISH} "A quiet, local-first notes app."
LangString DescNoot ${LANG_SWEDISH} "En lugn anteckningsapp där allt sparas lokalt."
LangString DescBloop ${LANG_ENGLISH} "DNS, WHOIS, network devices, a terminal and developer tools."
LangString DescBloop ${LANG_SWEDISH} "DNS, WHOIS, nätverksenheter, en terminal och utvecklarverktyg."
LangString DescPloof ${LANG_ENGLISH} "Frees up disk space, with a quarantine you empty when you like."
LangString DescPloof ${LANG_SWEDISH} "Frigör diskutrymme, med en karantän som du tömmer när du vill."
LangString Installing ${LANG_ENGLISH} "Installing"
LangString Installing ${LANG_SWEDISH} "Installerar"
LangString Failed ${LANG_ENGLISH} "could not be installed. Run its installer on its own from the release page."
LangString Failed ${LANG_SWEDISH} "kunde inte installeras. Kör dess installationsprogram för sig från releasesidan."


; Runs an app's own installer silently, from a temporary folder that NSIS removes afterwards.
!macro InstallApp NAME FILE
  SetOutPath "$PLUGINSDIR"
  File "/oname=${NAME}-setup.exe" "${FILE}"
  DetailPrint "$(Installing) ${NAME}…"
  ExecWait '"$PLUGINSDIR\${NAME}-setup.exe" /S' $0
  Delete "$PLUGINSDIR\${NAME}-setup.exe"
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION|MB_OK "${NAME} $(Failed)"
  ${EndIf}
!macroend

Function .onInit
  InitPluginsDir
FunctionEnd

!ifdef NOOT
Section "Noot" SecNoot
  !insertmacro InstallApp "Noot" "${NOOT}"
SectionEnd
!endif

!ifdef BLOOP
Section "Bloop" SecBloop
  !insertmacro InstallApp "Bloop" "${BLOOP}"
SectionEnd
!endif

!ifdef PLOOF
Section "Ploof" SecPloof
  !insertmacro InstallApp "Ploof" "${PLOOF}"
SectionEnd
!endif

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !ifdef NOOT
    !insertmacro MUI_DESCRIPTION_TEXT ${SecNoot} "$(DescNoot)"
  !endif
  !ifdef BLOOP
    !insertmacro MUI_DESCRIPTION_TEXT ${SecBloop} "$(DescBloop)"
  !endif
  !ifdef PLOOF
    !insertmacro MUI_DESCRIPTION_TEXT ${SecPloof} "$(DescPloof)"
  !endif
!insertmacro MUI_FUNCTION_DESCRIPTION_END
