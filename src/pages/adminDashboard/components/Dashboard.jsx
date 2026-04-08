import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  MapPin,
  Users,
  Clock,
  FileText
} from 'lucide-react';
import { supabase } from '../../homePage/signUp/supabaseClient';

const Dashboard = () => {
  const [stats, setStats] = useState({
    totalReports: 0,
    verifiedReports: 0,
    activeAlerts: 0,
    totalUsers: 0
  });
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch all reports
        const { data: reports, error: reportsError } = await supabase
          .from('reports')
          .select('*')
          .order('created_at', { ascending: false });

        if (reportsError) throw reportsError;

        // Fetch user count from profiles
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id');

        if (profilesError) throw profilesError;

        const totalReports = reports?.length || 0;
        const verifiedReports = reports?.filter(r => r.isverified === true).length || 0;
        const activeAlerts = reports?.filter(r => r.severity === 'High severity ocean hazard' || r.severity === 'critical').length || 0;
        const totalUsers = profiles?.length || 0;

        setStats({ totalReports, verifiedReports, activeAlerts, totalUsers });

        // Build recent activity from actual reports
        const recent = (reports || []).slice(0, 5).map((r) => ({
          id: r.id,
          type: r.isverified ? 'Verified Report' : 'New Report',
          location: r.latitude && r.longitude
            ? `${r.latitude.toFixed(3)}, ${r.longitude.toFixed(3)}`
            : 'Unknown',
          time: getTimeSince(new Date(r.created_at)),
          status: r.isverified ? 'verified' : 'pending',
          description: r.description || r.hazard_type
        }));

        setRecentActivity(recent);
      } catch (err) {
        console.error('Error fetching dashboard data:', err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const getTimeSince = (date) => {
    const now = new Date();
    const diffMs = now - date;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays > 0) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours > 0) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    if (diffMinutes > 0) return `${diffMinutes} minute${diffMinutes > 1 ? 's' : ''} ago`;
    return 'just now';
  };

  const statCards = [
    {
      title: 'Total Reports',
      value: stats.totalReports,
      icon: FileText,
      color: '#73628A'
    },
    {
      title: 'Verified Reports',
      value: stats.verifiedReports,
      icon: CheckCircle,
      color: '#313D5A'
    },
    {
      title: 'Active Alerts',
      value: stats.activeAlerts,
      icon: AlertTriangle,
      color: '#183642'
    },
    {
      title: 'Active Users',
      value: stats.totalUsers,
      icon: Users,
      color: '#73628A'
    }
  ];

  const getStatusColor = (status) => {
    switch (status) {
      case 'urgent': return '#183642';
      case 'verified': return '#73628A';
      case 'pending': return '#CBC5EA';
      case 'completed': return '#73628A';
      default: return '#EAEAEA';
    }
  };

  if (loading) {
    return <div className="p-8 text-gray-500">Loading dashboard...</div>;
  }

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold" style={{ color: '#313D5A' }}>Dashboard</h1>
        <p className="text-gray-600 mt-2">Welcome back! Here's what's happening with ocean hazard reports.</p>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {statCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div key={index} className="bg-white rounded-lg p-6 shadow-md hover:shadow-lg transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 rounded-lg" style={{ backgroundColor: `${stat.color}20` }}>
                  <Icon size={24} style={{ color: stat.color }} />
                </div>
              </div>
              <h3 className="text-2xl font-bold" style={{ color: '#313D5A' }}>{stat.value}</h3>
              <p className="text-gray-600 text-sm mt-1">{stat.title}</p>
            </div>
          );
        })}
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-lg shadow-md">
        <div className="p-6 border-b" style={{ borderColor: '#EAEAEA' }}>
          <h2 className="text-xl font-bold" style={{ color: '#313D5A' }}>Recent Activity</h2>
          <p className="text-gray-600 text-sm mt-1">Latest updates and reports from the platform</p>
        </div>
        <div className="p-6">
          {recentActivity.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No recent activity</p>
          ) : (
            <div className="space-y-4">
              {recentActivity.map((activity) => (
                <div key={activity.id} className="flex items-start space-x-4 p-4 rounded-lg hover:bg-gray-50 transition-colors">
                  <div
                    className="w-3 h-3 rounded-full mt-2 flex-shrink-0"
                    style={{ backgroundColor: getStatusColor(activity.status) }}
                  ></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-semibold" style={{ color: '#313D5A' }}>{activity.type}</h4>
                      <span className="text-xs text-gray-500 flex items-center">
                        <Clock size={12} className="mr-1" />
                        {activity.time}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mb-1">{activity.description}</p>
                    <p className="text-xs" style={{ color: '#73628A' }}>
                      <MapPin size={12} className="inline mr-1" />
                      {activity.location}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
