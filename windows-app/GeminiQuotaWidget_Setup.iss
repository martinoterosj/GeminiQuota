; Instalador comercial estándar de Windows 11 (Inno Setup 6)
; Compila un asistente clásico "Siguiente -> Instalar -> Finalizar"
; con desinstalador en Configuración -> Aplicaciones instaladas.

#define MyAppName "Gemini Quota Widget"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Gemini Quota"
#define MyAppExeName "GeminiQuotaWidget.exe"

[Setup]
AppId={{8F6D5A1C-4B2E-4C9A-9E71-3F5B8C2D1A04}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
OutputDir=installer_output
OutputBaseFilename=GeminiQuotaWidget-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
UninstallDisplayIcon={app}\{#MyAppExeName}
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear acceso directo en el Escritorio"; GroupDescription: "Accesos directos:"
Name: "startup"; Description: "Iniciar automáticamente con Windows 11"; GroupDescription: "Inicio:"

[Files]
Source: "dist\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "sample_usage_logs.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "INSTALAR_EXTENSION.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\chrome-extension\*"; DestDir: "{app}\chrome-extension"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Cómo instalar la extensión de Chrome"; Filename: "{app}\INSTALAR_EXTENSION.html"
Name: "{group}\Desinstalar {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "GeminiQuotaWidget"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Ejecutar {#MyAppName} ahora"; Flags: nowait postinstall skipifsilent
Filename: "{app}\INSTALAR_EXTENSION.html"; Description: "Ver instrucciones para activar la extensión en Chrome"; Flags: shellexec nowait postinstall skipifsilent
