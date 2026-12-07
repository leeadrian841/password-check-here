import React from 'react';
import { Card } from './ui/card';
import { Clock, Zap, AlertTriangle } from 'lucide-react';

const INSTANT = { seconds: 0, display: 'Instant' };

export const BreachTimer = ({ analysis, breachData }) => {
  // A password found by the live breach check is in attacker wordlists: cracked on the first guesses
  const breached = analysis.isBreached || breachData?.is_breached;
  const timeToCrack = breached ? INSTANT : analysis.timeToCrack;
  const crackTimes = analysis.crackTimes.map(s => (breached ? { ...s, ...INSTANT } : s));

  const getIconForTime = () => {
    if (timeToCrack.seconds < 60) {
      return <AlertTriangle className="w-6 h-6 text-red-500" />;
    } else if (timeToCrack.seconds < 3600) {
      return <Zap className="w-6 h-6 text-orange-500" />;
    } else {
      return <Clock className="w-6 h-6 text-accent" />;
    }
  };

  const getColorClass = () => {
    if (timeToCrack.seconds < 60) {
      return 'from-red-500 to-red-600';
    } else if (timeToCrack.seconds < 3600) {
      return 'from-orange-500 to-orange-600';
    } else if (timeToCrack.seconds < 86400) {
      return 'from-yellow-500 to-yellow-600';
    } else if (timeToCrack.seconds < 2592000) {
      return 'from-green-500 to-green-600';
    } else {
      return 'from-emerald-500 to-emerald-600';
    }
  };

  const dictionaryVulnerable = breached || analysis.hasPatterns;
  // Brute force only matters when no smarter attack applies; judge it by the worst-case offline time (< 1 year)
  const bruteForceAtRisk = timeToCrack.seconds < 31536000;

  return (
    <Card className="p-6 border-border/50 bg-card shadow-lg overflow-hidden relative">
      <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-primary/10 to-accent/10 rounded-full blur-3xl"></div>

      <div className="relative z-10 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
            {getIconForTime()}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">Estimated Breach Time</h3>
            <p className="text-sm text-muted-foreground">How fast could hackers or AI crack this password?</p>
          </div>
        </div>

        <div className="p-6 rounded-xl bg-muted/30 border border-border">
          <div className="text-center space-y-2">
            <div className={`text-4xl sm:text-5xl font-bold bg-gradient-to-r ${getColorClass()} bg-clip-text text-transparent`}>
              {timeToCrack.display}
            </div>
            <p className="text-sm text-muted-foreground">
              Worst case: hash leaked from a site using a fast hash, attacked with pattern-aware guessing on a modern GPU rig
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {crackTimes.map(s => (
            <div key={s.key} className="flex items-center justify-between gap-2 p-3 rounded-lg bg-muted/50">
              <div className="text-xs text-muted-foreground">{s.label}</div>
              <div className="text-sm font-semibold text-foreground whitespace-nowrap">{s.display}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
            <div className="w-2 h-2 rounded-full bg-primary"></div>
            <div>
              <div className="text-xs text-muted-foreground">Dictionary Attack</div>
              <div className="text-sm font-semibold text-foreground">
                {dictionaryVulnerable ? 'Vulnerable' : 'Protected'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
            <div className="w-2 h-2 rounded-full bg-accent"></div>
            <div>
              <div className="text-xs text-muted-foreground">Brute Force</div>
              <div className="text-sm font-semibold text-foreground">
                {bruteForceAtRisk ? 'At Risk' : 'Secure'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
            <div className="w-2 h-2 rounded-full bg-primary"></div>
            <div>
              <div className="text-xs text-muted-foreground">AI Pattern</div>
              <div className="text-sm font-semibold text-foreground">
                {analysis.hasPatterns ? 'Detected' : 'None'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};

export default BreachTimer;
