import { Plus_Jakarta_Sans } from "next/font/google";
import ToastRegion from "@/shared/components/ToastRegion";
import DeferredGoogleAnalytics from "@/shared/components/DeferredGoogleAnalytics";
import "./globals.css";
import "./enterprise.css";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import "@/lib/network/initOutboundProxy"; // Auto-initialize outbound proxy env
import "@/shared/services/bootstrap"; // Auto-run initializeApp (watchdog, auto-resume tunnel)
import { initConsoleLogCapture } from "@/lib/consoleLogBuffer";
import { RuntimeI18nProvider } from "@/i18n/RuntimeI18nProvider";
import { getSettings } from "@/lib/localDb";
import { normalizeWorkspaceLayout, normalizeWorkspaceTheme } from "@/shared/utils/workspaceTheme";

// Hook console immediately at module load time (server-side only, runs once)
initConsoleLogCapture();

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

export const metadata = {
  title: "AI Gateway | Infrastructure Management",
  description: "One endpoint for all your AI providers. Manage keys, monitor usage, and scale effortlessly.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a0a0a",
};

async function readWorkspaceAppearance() {
  try {
    const settings = await getSettings();
    return {
      workspaceTheme: normalizeWorkspaceTheme(settings.workspaceTheme),
      workspaceLayout: normalizeWorkspaceLayout(settings.workspaceLayout),
    };
  } catch {
    return { workspaceTheme: "system", workspaceLayout: "enterprise" };
  }
}

export default async function RootLayout({ children }) {
  const { workspaceTheme, workspaceLayout } = await readWorkspaceAppearance();

  return (
    <html lang="en" className={jakarta.variable} data-layout="enterprise" suppressHydrationWarning>
      <head>
        {/* Apply persisted theme before first paint so a reload does not flash the
            default (light) theme before the client store hydrates. Login, fallback
            account pages, and public share pages follow the admin-defined workspace
            appearance. Workspace keeps the admin layout and uses the theme chosen
            in the account menu. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{
              var root=document.documentElement;
              var path=location.pathname||'';
              var chat=path==='/chat'||path.indexOf('/chat/')===0;
              var shell='';
              try{shell=sessionStorage.getItem('app.shell')||'';}catch(e){}
              var workspace=path.indexOf('/workspace')===0||(chat&&shell!=='dashboard');
              var managed=path==='/login'||path.indexOf('/login/')===0||path==='/account'||path.indexOf('/account/')===0||path==='/share'||path.indexOf('/share/')===0;
              var theme='system';
              var state=(JSON.parse(localStorage.getItem('theme'))||{}).state||{};
              if(workspace){
                if(${JSON.stringify(workspaceLayout)}==='glass') root.dataset.layout='glass';
                theme=state.workspaceThemeChosen?(state.theme||'system'):${JSON.stringify(workspaceTheme)};
              }else if(managed){
                if(${JSON.stringify(workspaceLayout)}==='glass') root.dataset.layout='glass';
                theme=${JSON.stringify(workspaceTheme)};
              }else{
                if(state.layout==='glass') root.dataset.layout='glass';
                theme=state.theme||'system';
              }
              if(theme==='dark'||(theme==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)) root.classList.add('dark');
            }catch(e){}})();`,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `var d=document,r=d.documentElement,f=function(){r.classList.add('fonts-loaded')};if(d.fonts&&d.fonts.load){d.fonts.load('24px "Material Symbols Outlined"').then(f).catch(f);setTimeout(f,3000)}else{f()}`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider workspaceTheme={workspaceTheme} workspaceLayout={workspaceLayout}>
          <RuntimeI18nProvider>
            {children}
            <ToastRegion />
          </RuntimeI18nProvider>
        </ThemeProvider>
        <DeferredGoogleAnalytics gaId={"G-LC959F603F"} />
      </body>
    </html>
  );
}
