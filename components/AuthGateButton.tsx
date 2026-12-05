'use client';

import { createClient } from '@/lib/supabase/client';
import { loginPath } from '@/lib/auth/hub';
import { trackSftdEvent } from '@/lib/analytics';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function AuthGateButton() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const handleClick = async () => {
    setIsLoading(true);
    trackSftdEvent('enter_hub_cta_click', { target: 'submit' });
    const supabase = await createClient();
    
    // Check current Supabase Auth user state
    const { data: { user } } = await supabase.auth.getUser();
    
    if (user) {
      // Valid session exists: Open SFTD Intake Form
      router.push('/submit');
    } else {
      // NO session exists: Redirect to SunShade Hub login route
      window.location.href = loginPath('/submit');
    }
    
    setIsLoading(false);
  };

  return (
    <button 
      onClick={handleClick}
      className="cta-btn"
      disabled={isLoading}
    >
      {isLoading ? 'Checking...' : 'Add Your Story'}
    </button>
  );
}
