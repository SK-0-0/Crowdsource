import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import HomePage from './pages/homePage/HomePage';
import UserDashboard from './pages/userDashboard/UserDashboard';
import AdminDashboard from './pages/adminDashboard/AdminDashboard';
import { supabase } from './pages/homePage/signUp/supabaseClient';
import ProtectedRoute from './pages/homePage/signUp/ProtectedRoute';

function App() {
  const [session, setSession] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);

  // Fetch user role with timeout to prevent infinite loading
  const fetchUserRole = async (userId) => {
    console.log("Fetching role for userId:", userId);
    try {
      // Race between the query and a 5-second timeout
      const result = await Promise.race([
        supabase
          .from("profiles")
          .select("role")
          .eq("id", userId)
          .maybeSingle(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Profile fetch timeout")), 5000)
        ),
      ]);

      const { data, error } = result;

      if (error) {
        console.error("Error fetching role:", error);
        return null;
      }
      if (data) {
        console.log("Role found:", data.role);
        return data.role;
      }
      console.warn("No role found for user:", userId);
      return null;
    } catch (err) {
      console.error("Exception fetching role:", err.message);
      // On timeout, try a direct REST fetch as fallback
      try {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
        const tokenData = JSON.parse(
          localStorage.getItem(`sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`) || '{}'
        );
        const accessToken = tokenData?.access_token;

        if (accessToken) {
          const res = await fetch(
            `${supabaseUrl}/rest/v1/profiles?select=role&id=eq.${userId}`,
            {
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${accessToken}`,
              },
            }
          );
          const rows = await res.json();
          if (Array.isArray(rows) && rows.length > 0) {
            console.log("Role found via fallback:", rows[0].role);
            return rows[0].role;
          }
        }
      } catch (fallbackErr) {
        console.error("Fallback fetch also failed:", fallbackErr);
      }
      return null;
    }
  };

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        // Get session - also with timeout
        const sessionResult = await Promise.race([
          supabase.auth.getSession(),
          new Promise((resolve) =>
            setTimeout(() => resolve({ data: { session: null }, error: null }), 5000)
          ),
        ]);

        const currentSession = sessionResult?.data?.session;
        if (!isMounted) return;

        setSession(currentSession);

        if (currentSession?.user) {
          const userRole = await fetchUserRole(currentSession.user.id);
          if (isMounted) setRole(userRole);
        }
      } catch (err) {
        console.error("Init error:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    init();

    // Auth state change listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, newSession) => {
        if (!isMounted) return;
        setSession(newSession);

        if (newSession?.user) {
          const userRole = await fetchUserRole(newSession.user.id);
          if (isMounted) {
            setRole(userRole);
            setLoading(false);
          }
        } else {
          if (isMounted) {
            setRole(null);
            setLoading(false);
          }
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (loading) return <p>Loading...</p>;

  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/UserDashboard"
            element={
              <ProtectedRoute session={session} role={role} requiredRole="user">
                <UserDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/AdminDashboard"
            element={
              <ProtectedRoute session={session} role={role} requiredRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
