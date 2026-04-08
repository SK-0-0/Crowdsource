import React, { useState, useEffect } from 'react';
import { supabase } from '../../homePage/signUp/supabaseClient';
import { X } from "lucide-react";

const SocialMediaAnalytics = () => {
  const [images, setImages] = useState([]);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    const fetchImages = () => {
      const files = [
        "likes_vs_retweets.png",
        "replies_distribution.png",
        "severity_distribution.png",
        "top10_tweets_by_engagement.png",
        "tweets_over_time.png",
      ];

      const urls = files.map((file) => {
        const { data } = supabase.storage
          .from("ReportImages")
          .getPublicUrl(`analyticsGraphs/${file}`);
        return { name: file, url: data.publicUrl };
      });

      setImages(urls);
    };

    fetchImages();
  }, []);

  const hazardPosts = [
    {
      id: 1,
      platform: 'Twitter',
      content: 'Massive waves hitting the Santa Monica pier! Everyone stay safe! #tsunami #santamonica',
      author: '@surfer_dude_ca',
      engagement: { likes: 234, shares: 89, comments: 45 },
      sentiment: 'negative',
      hazardType: 'tsunami',
      timestamp: '2 hours ago',
      verified: true
    },
    {
      id: 2,
      platform: 'Instagram',
      content: 'Beautiful but dangerous rip currents at Miami Beach today. Lifeguards on high alert.',
      author: '@miami_beach_watch',
      engagement: { likes: 567, shares: 123, comments: 78 },
      sentiment: 'neutral',
      hazardType: 'rip current',
      timestamp: '4 hours ago',
      verified: true
    },
    {
      id: 3,
      platform: 'Facebook',
      content: 'Storm surge warning for Galveston area. Residents advised to evacuate low-lying areas.',
      author: 'Galveston Weather Service',
      engagement: { likes: 892, shares: 456, comments: 167 },
      sentiment: 'negative',
      hazardType: 'storm surge',
      timestamp: '6 hours ago',
      verified: true
    }
  ];

  const getSentimentColor = (sentiment) => {
    switch (sentiment) {
      case 'positive': return '#73628A';
      case 'neutral': return '#CBC5EA';
      case 'negative': return '#183642';
      default: return '#EAEAEA';
    }
  };

  const getPlatformColor = (platform) => {
    switch (platform) {
      case 'Twitter': return '#313D5A';
      case 'Instagram': return '#73628A';
      case 'Facebook': return '#183642';
      default: return '#EAEAEA';
    }
  };

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold" style={{ color: '#313D5A' }}>Social Media Analytics</h1>
        <p className="text-gray-600 mt-2">Monitor Twitter activity and public engagement on Hazard related posts.</p>
      </div>

      {/* Analytics Graphs from Supabase Storage */}
      <div className="p-6">
        <h2 className="text-xl font-bold mb-4 text-center" style={{ color: '#313D5A' }}>
          Analytics Graphs
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {images.map((img) => (
            <div
              key={img.name}
              className="bg-white shadow-md rounded-2xl overflow-hidden hover:scale-105 transition-transform cursor-pointer"
              onClick={() => setSelectedImage(img)}
            >
              <img
                src={img.url}
                alt={img.name}
                className="w-full h-64 object-contain bg-gray-50"
              />
              <div className="p-2 text-center text-sm text-gray-600">
                {img.name.replace(".png", "").replace(/_/g, " ")}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Fullscreen Image Modal */}
      {selectedImage && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50">
          <button
            className="absolute top-6 right-6 text-white text-3xl"
            onClick={() => setSelectedImage(null)}
          >
            <X size={32} />
          </button>
          <img
            src={selectedImage.url}
            alt={selectedImage.name}
            className="max-h-[90vh] max-w-[90vw] object-contain rounded-lg shadow-lg"
          />
        </div>
      )}

      {/* Recent Hazard Posts */}
      <div className="mt-8">
        <div className="bg-white rounded-lg shadow-md">
          <div className="p-6 border-b" style={{ borderColor: '#EAEAEA' }}>
            <h2 className="text-xl font-bold" style={{ color: '#313D5A' }}>Recent Hazard-Related Posts</h2>
            <p className="text-gray-600 text-sm mt-1">Latest social media activity about ocean hazards</p>
          </div>
          <div className="p-6">
            <div className="space-y-6">
              {hazardPosts.map((post) => (
                <div key={post.id} className="border-b pb-6 last:border-b-0" style={{ borderColor: '#EAEAEA' }}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      <div
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: getPlatformColor(post.platform) }}
                      ></div>
                      <span className="font-semibold text-sm" style={{ color: '#313D5A' }}>
                        {post.author}
                      </span>
                      <span className="text-xs text-gray-500">{post.platform}</span>
                      {post.verified && (
                        <span className="text-xs px-2 py-1 rounded text-white" style={{ backgroundColor: '#73628A' }}>
                          Verified
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-gray-500">{post.timestamp}</span>
                  </div>

                  <p className="text-gray-800 mb-3">{post.content}</p>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4 text-sm text-gray-600">
                      <span>{post.engagement.likes} likes</span>
                      <span>{post.engagement.shares} shares</span>
                      <span>{post.engagement.comments} comments</span>
                    </div>

                    <div className="flex items-center space-x-2">
                      <span
                        className="px-2 py-1 rounded text-xs text-white capitalize"
                        style={{ backgroundColor: getSentimentColor(post.sentiment) }}
                      >
                        {post.sentiment}
                      </span>
                      <span className="text-xs px-2 py-1 rounded" style={{ backgroundColor: '#EAEAEA', color: '#313D5A' }}>
                        {post.hazardType}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SocialMediaAnalytics;
