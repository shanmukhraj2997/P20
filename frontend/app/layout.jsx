import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import ParallaxBackdrop from '@/components/ParallaxBackdrop';

export const metadata = {
  title: 'P20 Campus Resource Booking Platform - Lovely Professional University',
  description: 'Unified Campus Resource, Laboratory & Facility Booking Platform at Lovely Professional University',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="text-[#111111] min-h-screen font-sans antialiased relative selection:bg-[#F58220]/20 selection:text-[#D96A0B]">
        <ParallaxBackdrop />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
