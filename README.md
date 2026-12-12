# JuliOS

JuliOS är ett litet skrivbord byggt med Vite, vanilla JavaScript, PWA och Electron.

## 1. Installera verktyg

Installera:
- Node.js (LTS): https://nodejs.org/
- Visual Studio Code: https://code.visualstudio.com/

## 2. Öppna projektet

1. Packa upp `julios.zip`.
2. Öppna mappen `julios` i VS Code.
3. Öppna terminalen i VS Code: **Terminal → New Terminal**.
4. Kör:

```bash
npm install
```

## 3. Starta JuliOS i webbläsaren

```bash
npm run dev
```

Öppna adressen som visas i terminalen, vanligtvis http://localhost:5173.

## 4. Testa Windows-programmet lokalt

```bash
npm run electron:dev
```

Det startar Vite och öppnar JuliOS i ett eget skrivbordsfönster.

## 5. Bygg en nedladdningsbar Windows-installation (.exe)

Kör på en Windows-dator:

```bash
npm run electron:build
```

När bygget är klart finns installationsfilen i mappen `release`.

## 6. Installera som webbapp (PWA)

Publicera webbversionen på en HTTPS-adress, till exempel via Vercel. Öppna sidan i Chrome eller Edge och välj installationsikonen i adressfältet eller webbläsarens meny → **Installera JuliOS**.

PWA-installation kräver HTTPS (localhost fungerar också för lokal testning).

## Funktioner i version 1.0

- Skrivbord, appikoner, dock och startmeny
- Fönster som går att flytta, minimera och stänga
- Anteckningar med autosparning
- Miniräknare
- Enkel lokal fillista
- Webbläsarapp som öppnar sidor i en separat flik
- Inställningar för ljust/mörkt tema och bakgrund
- Lokal lagring i webbläsaren
- PWA-stöd och Electron-konfiguration

## Viktigt

Det här är ett skrivbordssystem som körs ovanpå Windows/macOS/Linux, inte ett fristående operativsystem som ersätter Windows. Filhanteraren i första versionen är en intern lista och läser inte datorns riktiga mappar. Windows-installationsfilen byggs på en Windows-dator.
