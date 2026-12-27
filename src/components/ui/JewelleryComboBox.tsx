'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, ChevronDown } from 'lucide-react';

interface TaxonomyItem {
  id?: string;
  name: string;
  nameHi?: string | null;
  metal: 'GOLD' | 'SILVER';
  defaultPurityPpt?: number | null;
}

interface JewelleryComboBoxProps {
  metal?: 'GOLD' | 'SILVER';
  value: string;
  onChange: (value: string, purityPpt?: number) => void;
  placeholder?: string;
  className?: string;
}

export function JewelleryComboBox({
  metal = 'GOLD',
  value,
  onChange,
  placeholder = 'Select or type custom jewellery name...',
  className = '',
}: JewelleryComboBoxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState(value || '');
  const [suggestions, setSuggestions] = useState<TaxonomyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync external value changes
  useEffect(() => {
    setSearchTerm(value || '');
  }, [value]);

  // Fetch suggestions when search term or metal changes
  useEffect(() => {
    let active = true;
    const fetchTaxonomy = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/v1/taxonomy/jewellery?metal=${metal}&q=${encodeURIComponent(searchTerm)}&limit=25`,
          { credentials: 'include' }
        );
        const json = await res.json();
        if (active && json.ok && Array.isArray(json.data)) {
          setSuggestions(json.data);
        }
      } catch (e) {
        console.error('Failed to load jewellery taxonomy', e);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchTaxonomy();
    return () => {
      active = false;
    };
  }, [metal, searchTerm]);

  // Click outside listener
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = (item: TaxonomyItem) => {
    setSearchTerm(item.name);
    onChange(item.name, item.defaultPurityPpt || undefined);
    setIsOpen(false);

    // Record usage asynchronously
    fetch('/api/v1/taxonomy/jewellery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metal: item.metal,
        name: item.name,
        nameHi: item.nameHi,
        defaultPurityPpt: item.defaultPurityPpt,
      }),
      credentials: 'include',
    }).catch(() => {});
  };

  const handleCustomBlur = () => {
    const trimmed = searchTerm.trim();
    if (trimmed && trimmed !== value) {
      onChange(trimmed);

      // Record custom name to taxonomy
      fetch('/api/v1/taxonomy/jewellery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metal,
          name: trimmed,
        }),
        credentials: 'include',
      }).catch(() => {});
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={handleCustomBlur}
          placeholder={placeholder}
          className="w-full px-3 py-1.5 pr-8 bg-surface border border-border rounded-lg text-xs font-bold text-text focus:outline-none focus:border-primary shadow-2xs"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          className="absolute right-2 text-text-muted hover:text-text p-0.5"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-surface border border-border rounded-xl shadow-lg divide-y divide-border/50">
          {searchTerm.trim().length > 0 &&
            !suggestions.some((s) => s.name.toLowerCase() === searchTerm.trim().toLowerCase()) && (
              <div
                onMouseDown={() => {
                  onChange(searchTerm.trim());
                  setIsOpen(false);
                  fetch('/api/v1/taxonomy/jewellery', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ metal, name: searchTerm.trim() }),
                    credentials: 'include',
                  }).catch(() => {});
                }}
                className="p-2.5 bg-primary/5 hover:bg-primary/10 cursor-pointer text-xs font-bold text-primary flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Add custom: "{searchTerm.trim()}"</span>
              </div>
            )}

          {suggestions.length > 0 ? (
            suggestions.map((item) => (
              <div
                key={item.name}
                onMouseDown={() => handleSelect(item)}
                className="px-3 py-2 hover:bg-surface-2 cursor-pointer flex items-center justify-between text-xs transition-colors"
              >
                <span className="font-semibold text-text">{item.name}</span>
                {item.nameHi && (
                  <span className="text-[10px] text-text-muted bg-surface-2 px-1.5 py-0.5 rounded border border-border/50">
                    {item.nameHi}
                  </span>
                )}
              </div>
            ))
          ) : (
            <div className="p-3 text-center text-xs text-text-muted">
              {loading ? 'Searching...' : 'No suggestions. Type any custom jewellery name!'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
