Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
electronExe = scriptDir & "\node_modules\electron\dist\electron.exe"

If Not fso.FileExists(electronExe) Then
  MsgBox "No se encontró Electron. Ejecuta 'npm install' y 'npm run build' en la carpeta del proyecto.", vbExclamation, "Advantun Hub"
  WScript.Quit 1
End If

WshShell.CurrentDirectory = scriptDir
WshShell.Run """" & electronExe & """ """ & scriptDir & """", 1, False
