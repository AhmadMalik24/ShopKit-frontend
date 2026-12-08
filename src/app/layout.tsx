import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShopKit",
  description: "ShopKit store management dashboard",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("shopkit-theme");if(t==="dark"||t==="light")document.documentElement.dataset.shopkitTheme=t}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
