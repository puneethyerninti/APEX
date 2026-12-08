"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import AutoCarousel from '@/components/AutoCarousel';
import { api } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';

export default function Page() {
  const { user } = useAppStore();
  const [selectedProperty, setSelectedProperty] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [properties, setProperties] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [listingType, setListingType] = useState('sell');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    message: ''
  });

  const fetchProperties = async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/realty/property/all');
      if (!Array.isArray(data.properties)) throw new Error('Invalid property response');
      setProperties(data.properties);
    } catch { setError('Properties could not be refreshed. Please try again.'); }
    finally { setLoading(false); }
  };

  React.useEffect(() => {
    void fetchProperties();
  }, []);
  const visible = properties.filter(p => p.listingType === listingType && (!propertyType || p.propertyType === propertyType) && `${p.title} ${p.description || ''}`.toLowerCase().includes(search.toLowerCase()));

  const openInquiry = (propertyId: string, propertyTitle: string) => {
    setSelectedPropertyId(propertyId);
    setSelectedProperty(propertyTitle);
    setIsSuccess(false);
  };

  const closeForm = () => {
    setSelectedPropertyId(null);
    setSelectedProperty(null);
    setIsSuccess(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await api.post('/realty/inquire', {
        propertyId: selectedPropertyId,
        propertyTitle: selectedProperty,
        userId: user?.uid || 'guest',
        contactData: formData
      });
      
      setIsSuccess(true);

      // Redirect to WhatsApp with form details
      let msg = `Hi APEX Team, I am interested in the property: ${selectedProperty}.\n\n`;
      msg += `*My Details:*\n`;
      msg += `Name: ${formData.name}\n`;
      msg += `Phone: ${formData.phone}\n`;
      if (formData.message) {
        msg += `Message: ${formData.message}\n`;
      }
      
      const encodedMessage = encodeURIComponent(msg);
      const whatsappUrl = `https://wa.me/919494273763?text=${encodedMessage}`;
      window.location.href = whatsappUrl;

    } catch (err) {
      console.error(err);
      alert('Failed to submit inquiry');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
    {/* HEADER */}
    <div className="sticky top-0 z-50 bg-white border-b border-gray-100 px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] flex items-center justify-between">
        <div className="flex items-center gap-3">
            <Link href="/" className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-600 hover:bg-gray-100 transition-colors">
                <i className="fa-solid fa-arrow-left"></i>
            </Link>
            <h1 className="font-black text-lg text-gray-900">APEX Realty</h1>
        </div>
        <button onClick={() => void fetchProperties()} title="Refresh properties" aria-label="Refresh properties" className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <i className="fa-solid fa-rotate-right"></i>
        </button>
    </div>

    {/* HERO SEARCH */}
    <div className="relative bg-emerald-900 pt-8 pb-12 px-4 overflow-hidden rounded-b-3xl shadow-md">
        {/* Background Video overlay */}
        <div className="absolute inset-0 z-0 bg-emerald-900">
            <video 
                src="/realty/Property Video.mp4" 
                autoPlay 
                loop 
                muted 
                playsInline 
                className="w-full h-full object-cover opacity-30"
            />
        </div>
        
        <div className="relative z-10">
            <h2 className="text-white text-xl font-black mb-1">Find your dream home</h2>
            <p className="text-emerald-100 text-xs mb-4">APEX Realty listings</p>
            
            <div className="bg-white p-2 rounded-2xl shadow-lg">
                <div className="flex border-b border-gray-100 mb-2">
                    <button onClick={() => setListingType('sell')} aria-pressed={listingType === 'sell'} className="flex-1 py-1.5 text-xs font-bold text-emerald-600">Buy</button>
                    <button onClick={() => setListingType('rent')} aria-pressed={listingType === 'rent'} className="flex-1 text-center py-1.5 text-xs font-bold text-emerald-600">Rent</button>
                    <Link href="/realty/post" className="flex-1 text-center py-1.5 text-xs font-bold text-gray-400 hover:text-emerald-600">Sell</Link>
                </div>
                <div className="relative">
                    <i className="fa-solid fa-magnifying-glass absolute left-3 top-2.5 text-gray-400 text-xs"></i>
                    <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search properties" aria-label="Search properties" className="w-full bg-gray-50 border border-gray-100 rounded-xl pl-8 pr-4 py-2 text-xs focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" />
                </div>
            </div>
        </div>
    </div>

    {/* CATEGORY GRID */}
    <div className="px-4 mt-6 mb-6">
        <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider mb-3">Explore Properties</h3>
        <div className="grid grid-cols-4 gap-3">
            <button onClick={() => setPropertyType(propertyType === 'apartment' ? '' : 'apartment')} aria-pressed={propertyType === 'apartment'} className="flex flex-col items-center text-center gap-1.5 hover:scale-105 active:scale-95 transition-transform">
                <div className="w-12 h-12 rounded-xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-emerald-600 text-lg"><i className="fa-solid fa-leaf"></i></div>
                <span className="text-[9px] font-bold text-gray-600">Apartments</span>
            </button>
            <button onClick={() => setPropertyType(propertyType === 'villa' ? '' : 'villa')} aria-pressed={propertyType === 'villa'} className="flex flex-col items-center text-center gap-1.5 hover:scale-105 active:scale-95 transition-transform">
                <div className="w-12 h-12 rounded-xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-teal-600 text-lg"><i className="fa-solid fa-tractor"></i></div>
                <span className="text-[9px] font-bold text-gray-600">Villas</span>
            </button>
            <button onClick={() => setPropertyType(propertyType === 'plot' ? '' : 'plot')} aria-pressed={propertyType === 'plot'} className="flex flex-col items-center text-center gap-1.5 hover:scale-105 active:scale-95 transition-transform">
                <div className="w-12 h-12 rounded-xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-emerald-600 text-lg"><i className="fa-solid fa-map-location-dot"></i></div>
                <span className="text-[9px] font-bold text-gray-600">Open Plots</span>
            </button>
            <button onClick={() => setPropertyType(propertyType === 'commercial' ? '' : 'commercial')} aria-pressed={propertyType === 'commercial'} className="flex flex-col items-center text-center gap-1.5 hover:scale-105 active:scale-95 transition-transform">
                <div className="w-12 h-12 rounded-xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-teal-600 text-lg"><i className="fa-solid fa-city"></i></div>
                <span className="text-[9px] font-bold text-gray-600">Commercial</span>
            </button>
        </div>
    </div>

    {/* FEATURED TRACK */}
    <div className="mb-5">
        <div className="px-4 flex justify-between items-end mb-3">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider">Premium Collections</h3>
            <button onClick={() => { setSearch(''); setPropertyType(''); }} className="text-[9px] font-bold text-emerald-600">Clear Filters</button>
        </div>
        <div className="px-4 mb-2">
            {error && <p role="alert" className="mb-3 text-xs text-red-700">{error}</p>}
            {!loading && !error && !visible.length && <p className="py-4 text-xs text-gray-500">No available properties match this search.</p>}
            <AutoCarousel interval={4000}>
                {visible.map((prop) => (
                    <div key={prop._id} className="realty-card bg-white border border-gray-100 w-full overflow-hidden group cursor-pointer" onClick={() => openInquiry(prop._id, prop.title)}>
                        <div className="h-48 w-full bg-gray-200 overflow-hidden relative">
                            {prop.images?.[0] && <img src={prop.images[0]} alt={prop.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />}
                            <span className="absolute top-3 left-3 bg-black/60 text-white text-[10px] font-bold px-3 py-1 rounded uppercase tracking-wider">{prop.listingType}</span>
                        </div>
                        <div className="p-4">
                            <h4 className="font-black text-sm text-gray-900 truncate mb-1">{prop.title}</h4>
                            <p className="text-xs text-gray-500 mb-0 truncate"><i className="fa-solid fa-location-dot text-gray-400 mr-1"></i>{prop.propertyType}</p>
                        </div>
                    </div>
                ))}
            </AutoCarousel>
        </div>
    </div>

    {/* MODAL / FORM UI OVERLAY */}
    {selectedProperty && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 pb-0 sm:pb-4 transition-all">
            <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-[slideUp_0.3s_ease-out]">
                {/* Modal Header */}
                <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">Inquire Property</h2>
                        <p className="text-[10px] text-gray-500 truncate max-w-[200px]">{selectedProperty}</p>
                    </div>
                    <button onClick={closeForm} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200">
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                {/* Modal Body */}
                <div className="p-5 overflow-y-auto custom-scrollbar">
                    {isSuccess ? (
                        <div className="py-10 flex flex-col items-center text-center animate-[fadeIn_0.5s_ease-out]">
                            <div className="w-20 h-20 bg-green-100 text-green-500 rounded-full flex items-center justify-center text-4xl mb-4 shadow-sm">
                                <i className="fa-solid fa-check"></i>
                            </div>
                            <h3 className="text-xl font-black text-gray-900 mb-2">Inquiry Sent!</h3>
                            <p className="text-sm text-gray-500 max-w-[250px] mx-auto mb-6">
                                An APEX Realty agent will contact you shortly regarding &apos;{selectedProperty}&apos;.
                            </p>
                            <button onClick={closeForm} className="w-full py-3 bg-gray-900 text-white font-bold rounded-xl shadow-md">
                                Done
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-6">
                            {/* Inputs */}
                            <div>
                                <label className="block text-[11px] font-bold text-gray-700 mb-1">Full Name</label>
                                <input required type="text" placeholder="Enter your name" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all" />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-gray-700 mb-1">Phone Number</label>
                                <input required type="tel" placeholder="Enter mobile number" value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all" />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-gray-700 mb-1">Message (Optional)</label>
                                <textarea placeholder="I am interested in this property..." value={formData.message} onChange={(e) => setFormData({...formData, message: e.target.value})} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none h-20" />
                            </div>

                            <button type="submit" disabled={isSubmitting} className="mt-4 w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/30 hover:bg-emerald-700 active:scale-[0.98] transition-all flex justify-center items-center gap-2">
                                {isSubmitting ? (
                                    <><i className="fa-solid fa-circle-notch fa-spin"></i> Sending...</>
                                ) : (
                                    'Contact Agent'
                                )}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    )}
    </>
  );
}
