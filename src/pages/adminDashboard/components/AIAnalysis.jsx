import React, { useState, useEffect } from 'react';
import {
  Brain,
  RefreshCw,
  CheckCircle,
  XCircle,
  Clock,
  Image as ImageIcon,
  AlertTriangle,
  BarChart3,
  Loader,
  FileText,
  MapPin
} from 'lucide-react';
import { supabase } from '../../homePage/signUp/supabaseClient';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

const AIAnalysis = () => {
  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);

  const fetchReports = async () => {
    try {
      const { data, error } = await supabase
        .from('reports')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setReports(data || []);
    } catch (err) {
      console.error('Error fetching reports:', err);
    }
  };

  const computeSummary = (data) => {
    const total = data.length;
    const verifiedHazard = data.filter(r => r.isverified === true).length;
    const verifiedNotHazard = data.filter(r => r.isverified === false).length;
    const pendingCnn = data.filter(r => r.isverified === null).length;
    const withImages = data.filter(r => r.image_url).length;
    const nlpClassified = data.filter(r => r.severity && r.severity !== 'unclassified').length;
    const pendingNlp = total - nlpClassified;

    const severityCounts = {};
    data.forEach(r => {
      const sev = r.severity || 'unclassified';
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    });

    setSummary({
      total_reports: total,
      verified_hazard: verifiedHazard,
      verified_not_hazard: verifiedNotHazard,
      pending_cnn: pendingCnn,
      reports_with_images: withImages,
      nlp_classified: nlpClassified,
      pending_nlp: pendingNlp,
      severity_distribution: severityCounts,
    });
  };

  useEffect(() => {
    const load = async () => {
      await fetchReports();
      setLoading(false);
    };
    load();
  }, []);

  useEffect(() => {
    if (reports.length > 0) computeSummary(reports);
  }, [reports]);

  const runAnalysis = async () => {
    setAnalyzing(true);
    setAnalysisResult(null);
    try {
      const res = await fetch(`${FUNCTIONS_URL}/run-analysis`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Analysis failed');
      }
      const data = await res.json();
      setAnalysisResult(data);
      await fetchReports();
    } catch (err) {
      setAnalysisResult({ error: err.message });
    } finally {
      setAnalyzing(false);
    }
  };

  const getCnnBadge = (isverified) => {
    if (isverified === true) {
      return (
        <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium text-white" style={{ backgroundColor: '#183642' }}>
          <CheckCircle size={12} className="mr-1" /> Hazard
        </span>
      );
    }
    if (isverified === false) {
      return (
        <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium text-white" style={{ backgroundColor: '#73628A' }}>
          <XCircle size={12} className="mr-1" /> Not Hazard
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium text-gray-700" style={{ backgroundColor: '#EAEAEA' }}>
        <Clock size={12} className="mr-1" /> Pending
      </span>
    );
  };

  const getSeverityBadge = (severity, score) => {
    if (!severity || severity === 'unclassified') {
      return <span className="text-xs text-gray-400">Pending</span>;
    }
    if (severity === 'Not an ocean hazard') {
      return <span className="text-xs px-2 py-1 rounded bg-gray-200 text-gray-600">Not hazard</span>;
    }

    let color = '#CBC5EA';
    let label = severity;
    if (severity.toLowerCase().includes('high')) { color = '#183642'; label = 'High'; }
    else if (severity.toLowerCase().includes('medium')) { color = '#73628A'; label = 'Medium'; }
    else if (severity.toLowerCase().includes('low')) { color = '#CBC5EA'; label = 'Low'; }

    return (
      <div>
        <span className="px-2 py-1 rounded text-xs font-medium text-white" style={{ backgroundColor: color }}>
          {label}
        </span>
        {score > 0 && <span className="text-xs text-gray-500 ml-1">{score}%</span>}
      </div>
    );
  };

  if (loading) return <div className="p-8 text-gray-500">Loading analysis data...</div>;

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold flex items-center" style={{ color: '#313D5A' }}>
            <Brain size={32} className="mr-3" /> AI Analysis
          </h1>
          <p className="text-gray-600 mt-2">
            CNN image classification + NLP text severity — combined pipeline
          </p>
        </div>
        <button
          onClick={runAnalysis}
          disabled={analyzing}
          className="flex items-center px-5 py-2.5 rounded-lg text-white transition-colors hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: '#73628A' }}
        >
          {analyzing ? (
            <><Loader size={16} className="mr-2 animate-spin" /> Running Pipelines...</>
          ) : (
            <><RefreshCw size={16} className="mr-2" /> Run CNN + NLP Analysis</>
          )}
        </button>
      </div>

      {/* Analysis Result Banner */}
      {analysisResult && (
        <div className={`mb-6 p-4 rounded-lg ${analysisResult.error ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
          {analysisResult.error ? (
            <p><AlertTriangle size={16} className="inline mr-2" />{analysisResult.error}</p>
          ) : (
            <div>
              <p>
                <CheckCircle size={16} className="inline mr-2" />
                {analysisResult.message}
              </p>
              {analysisResult.note && <p className="text-sm mt-1 opacity-75">{analysisResult.note}</p>}
            </div>
          )}
        </div>
      )}

      {/* Summary Cards */}
      {summary && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
            <SummaryCard label="Total Reports" value={summary.total_reports} color="#313D5A" />
            <SummaryCard label="CNN: Hazard" value={summary.verified_hazard} color="#183642" />
            <SummaryCard label="CNN: Not Hazard" value={summary.verified_not_hazard} color="#73628A" />
            <SummaryCard label="CNN: Pending" value={summary.pending_cnn} color="#CBC5EA" />
            <SummaryCard label="NLP: Classified" value={summary.nlp_classified} color="#313D5A" />
            <SummaryCard label="NLP: Pending" value={summary.pending_nlp} color="#CBC5EA" />
          </div>

          {/* Severity Distribution */}
          {Object.keys(summary.severity_distribution).length > 0 && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-8">
              <h2 className="text-lg font-semibold mb-4 flex items-center" style={{ color: '#313D5A' }}>
                <BarChart3 size={20} className="mr-2" /> NLP Severity Distribution
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {Object.entries(summary.severity_distribution).map(([label, count]) => (
                  <div key={label} className="p-3 rounded-lg" style={{ backgroundColor: '#EAEAEA' }}>
                    <p className="text-xs text-gray-600 truncate">{label}</p>
                    <p className="text-xl font-bold" style={{ color: '#313D5A' }}>{count}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Reports Table */}
      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <div className="p-6 border-b" style={{ borderColor: '#EAEAEA' }}>
          <h2 className="text-xl font-bold" style={{ color: '#313D5A' }}>Report Analysis Details</h2>
          <p className="text-gray-600 text-sm mt-1">CNN image classification + NLP severity for each report</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead style={{ backgroundColor: '#EAEAEA' }}>
              <tr>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>ID</th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>Type</th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>Image</th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>
                  <div className="flex items-center"><ImageIcon size={14} className="mr-1" /> CNN Result</div>
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>
                  <div className="flex items-center"><FileText size={14} className="mr-1" /> NLP Severity</div>
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>Description</th>
                <th className="px-4 py-3 text-left text-sm font-semibold" style={{ color: '#313D5A' }}>Date</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report, index) => (
                <tr
                  key={report.id}
                  className={`border-b hover:bg-gray-50 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}
                >
                  <td className="px-4 py-3 text-sm font-medium" style={{ color: '#313D5A' }}>#{report.id}</td>
                  <td className="px-4 py-3 text-sm">{report.hazard_type}</td>
                  <td className="px-4 py-3">
                    {report.image_url ? (
                      <img src={report.image_url} alt="Report" className="w-14 h-14 object-cover rounded" />
                    ) : (
                      <span className="text-gray-400 text-xs flex items-center">
                        <ImageIcon size={14} className="mr-1" /> None
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{getCnnBadge(report.isverified)}</td>
                  <td className="px-4 py-3">{getSeverityBadge(report.severity, report.severity_score)}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 max-w-xs truncate">{report.description}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {new Date(report.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {reports.length === 0 && (
          <div className="p-8 text-center text-gray-500">No reports found</div>
        )}
      </div>
    </div>
  );
};

const SummaryCard = ({ label, value, color }) => (
  <div className="bg-white rounded-lg p-4 shadow-md">
    <p className="text-sm text-gray-600">{label}</p>
    <p className="text-2xl font-bold" style={{ color }}>{value}</p>
  </div>
);

export default AIAnalysis;
