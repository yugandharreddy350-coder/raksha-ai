import React from 'react';

export const Logo: React.FC<{ size?: number; showText?: boolean }> = ({
  size = 36,
  showText = true,
}) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M24 3L6 10.5V22.5C6 33.8 13.7 43.2 24 46C34.3 43.2 42 33.8 42 22.5V10.5L24 3Z"
          fill="#0F172A"
          stroke="#14B8A6"
          strokeWidth="2.5"
        />
        <circle cx="24" cy="23" r="10" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 3" />
        <path
          d="M24 14V32M15 23H33"
          stroke="#EF4444"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="24" cy="23" r="3" fill="#F8FAFC" />
      </svg>
      {showText && (
        <div className="flex flex-col leading-tight">
          <span className="text-base font-extrabold tracking-tight text-white">
            RAKSHA <span className="text-teal-400">AI</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Emergency Swarm
          </span>
        </div>
      )}
    </div>
  );
};
