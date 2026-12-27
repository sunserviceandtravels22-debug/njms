'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  Plus,
  ShoppingBag,
  ShieldCheck,
  Coins,
  CreditCard,
  Wallet,
  Receipt,
  PackageOpen,
} from 'lucide-react';

export function QuickActionMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Matches NJMS UI Map Quick Buttons
  const actions = [
    {
      label: 'New Sale (नया बिल)',
      description: 'Scan tag, split payment & GST invoice',
      href: '/sales/pos',
      icon: ShoppingBag,
      color: 'text-ink bg-surface-soft border border-hairline',
    },
    {
      label: 'New Girvi (नई गिरवी)',
      description: 'Weigh, value & create pledge ticket',
      href: '/girvi?action=new',
      icon: ShieldCheck,
      color: 'text-ink bg-sig-cream',
    },
    {
      label: 'Interest Receipt (ब्याज जमा)',
      description: 'Record girvi interest or part payment',
      href: '/girvi?status=ACTIVE',
      icon: Receipt,
      color: 'text-ink bg-sig-yellow/40',
    },
    {
      label: 'Release Girvi (गिरवी छुड़ाई)',
      description: 'Settle & release customer packet',
      href: '/girvi?status=ACTIVE&mode=release',
      icon: PackageOpen,
      color: 'text-ink bg-sig-mint/40',
    },
    {
      label: 'Receive Udhari (उधारी वसूली)',
      description: 'Collect credit dues & issue receipt',
      href: '/credit',
      icon: CreditCard,
      color: 'text-ink bg-sig-peach/30',
    },
    {
      label: 'Old Gold (पुराना सोना-चांदी)',
      description: 'Test touch, buy or exchange metal',
      href: '/old-gold',
      icon: Coins,
      color: 'text-ink bg-surface-soft border border-hairline',
    },
    {
      label: 'Expense / Cash (गल्ला खर्च)',
      description: 'Record shop expense or cash entry',
      href: '/cashbook',
      icon: Wallet,
      color: 'text-ink bg-surface-soft border border-hairline',
    },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-3 py-2 bg-primary text-on-primary font-medium text-xs rounded-[12px] hover:bg-primary-hover transition-colors active:scale-95"
        title="Quick Counter Actions"
      >
        <Plus className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-45' : ''}`} />
        <span className="hidden sm:inline">Quick Action</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-72 bg-canvas border border-hairline rounded-[12px] shadow-lg z-50 p-2 space-y-1 animate-in fade-in zoom-in-95">
          <div className="px-3 py-1.5 border-b border-hairline text-[10px] font-medium uppercase text-muted tracking-wider">
            Counter Quick Launch
          </div>
          {actions.map((act) => {
            const Icon = act.icon;
            return (
              <Link
                key={act.label}
                href={act.href}
                onClick={() => setIsOpen(false)}
                className="flex items-start gap-3 p-2 rounded-[10px] hover:bg-surface-soft transition-colors group"
              >
                <div className={`p-2 rounded-[8px] ${act.color} shrink-0`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-ink">{act.label}</div>
                  <div className="text-[11px] text-muted">{act.description}</div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
