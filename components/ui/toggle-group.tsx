'use client';

import * as React from 'react';

type ToggleGroupType = 'single' | 'multiple';

interface ToggleGroupContextValue {
  type?: ToggleGroupType;
  value?: any;
  onValueChange?: (value: any) => void;
  size?: 'default' | 'sm' | 'lg';
  variant?: 'default' | 'outline';
}

const ToggleGroupContext = React.createContext<ToggleGroupContextValue>({});

export interface ToggleGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  type?: ToggleGroupType;
  value?: any;
  defaultValue?: any;
  onValueChange?: (value: any) => void;
  size?: 'default' | 'sm' | 'lg';
  variant?: 'default' | 'outline';
}

export const ToggleGroup = React.forwardRef<HTMLDivElement, ToggleGroupProps>(
  ({ className = '', type = 'single', value: controlledValue, defaultValue, onValueChange, size = 'default', variant = 'default', children, ...props }, ref) => {
    const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
    const value = controlledValue !== undefined ? controlledValue : uncontrolledValue;

    const handleValueChange = (itemValue: string) => {
      let nextValue: any;
      if (type === 'multiple') {
        const arr = Array.isArray(value) ? value : [];
        nextValue = arr.includes(itemValue) ? arr.filter((v: string) => v !== itemValue) : [...arr, itemValue];
      } else {
        nextValue = value === itemValue ? '' : itemValue;
      }

      if (controlledValue === undefined) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    };

    return (
      <ToggleGroupContext.Provider value={{ type, value, onValueChange: handleValueChange, size, variant }}>
        <div ref={ref} className={`inline-flex items-center justify-center rounded-lg bg-muted/60 p-1 text-muted-foreground ${className}`} {...props}>
          {children}
        </div>
      </ToggleGroupContext.Provider>
    );
  }
);
ToggleGroup.displayName = 'ToggleGroup';

export interface ToggleGroupItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  size?: 'default' | 'sm' | 'lg';
  variant?: 'default' | 'outline';
}

export const ToggleGroupItem = React.forwardRef<HTMLButtonElement, ToggleGroupItemProps>(
  ({ className = '', value, children, disabled, ...props }, ref) => {
    const context = React.useContext(ToggleGroupContext);
    const isSelected = context.type === 'multiple'
      ? Array.isArray(context.value) && context.value.includes(value)
      : context.value === value;

    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        onClick={() => context.onValueChange?.(value)}
        className={`inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
          isSelected
            ? 'bg-background text-foreground shadow-sm'
            : 'hover:bg-muted hover:text-foreground'
        } ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);
ToggleGroupItem.displayName = 'ToggleGroupItem';
