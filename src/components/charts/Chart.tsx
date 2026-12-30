import { useCallback, useEffect, useRef } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsReactProps } from 'echarts-for-react';
import type { ECharts } from 'echarts';

/**
 * An ECharts chart that always fills its container.
 *
 * echarts-for-react fixes the size when it creates the chart and ignores the first change
 * after that, so a chart whose panel is laid out late stayed too narrow.
 */
export default function Chart({ onChartReady, ...props }: EChartsReactProps) {
  const observerRef = useRef<ResizeObserver | null>(null);
  useEffect(() => () => observerRef.current?.disconnect(), []);

  // Runs again whenever the library replaces the chart.
  const handleReady = useCallback((chart: ECharts) => {
    observerRef.current?.disconnect();
    const container = chart.getDom();
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = container;
      if (chart.isDisposed() || clientWidth === 0 || clientHeight === 0) return;
      if (clientWidth === chart.getWidth() && clientHeight === chart.getHeight()) return;
      chart.resize({ width: 'auto', height: 'auto' });
    });
    observer.observe(container);
    observerRef.current = observer;
    onChartReady?.(chart);
  }, [onChartReady]);

  return <ReactECharts {...props} autoResize={false} onChartReady={handleReady} />;
}
