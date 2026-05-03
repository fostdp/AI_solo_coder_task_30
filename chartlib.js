(function(global) {
  'use strict';

  const DEFAULT_COLORS = [
    '#FF5722', '#2196F3', '#4CAF50', '#9C27B0', '#FF9800',
    '#00BCD4', '#E91E63', '#3F51B5', '#8BC34A', '#673AB7'
  ];

  const DEFAULT_PADDING = { top: 50, right: 40, bottom: 80, left: 60 };
  const DEFAULT_DURATION = 800;
  const MIN_PADDING_LEFT = 40;
  const MAX_PADDING_LEFT = 120;
  const LABEL_FONT_SIZE = 12;
  const LABEL_ROTATION_THRESHOLD = 8;
  const MAX_LABEL_WIDTH = 50;
  const PIE_RADIUS_RATIO = 0.38;
  const PIE_HOLE_RATIO = 0;
  const PIE_EXPLODE_DISTANCE = 10;
  const RADAR_LEVELS = 5;

  class ChartLib {
    constructor(config) {
      this.container = typeof config.container === 'string' 
        ? document.querySelector(config.container) 
        : config.container;
      
      if (!this.container) {
        throw new Error('Container not found');
      }

      this.width = config.width || 800;
      this.height = config.height || 400;
      this.type = config.type || 'bar';
      this.data = config.data || { labels: [], values: [] };
      
      this.options = Object.assign({
        colors: DEFAULT_COLORS,
        animate: true,
        duration: DEFAULT_DURATION,
        title: '',
        showGrid: true,
        showLabels: true,
        showValues: true,
        padding: Object.assign({}, DEFAULT_PADDING),
        autoAdjustPadding: true,
        labelRotation: 'auto'
      }, config.options || {});

      this.svg = null;
      this.animationInProgress = false;
      this.currentChartElements = [];
      this._previousType = null;
      this._currentPositions = null;
      
      this._init();
    }

    _easing(t) {
      if (t < 0.5) {
        return 4 * t * t * t;
      }
      return 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    _easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    _easeInOutQuad(t) {
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }

    _estimateTextWidth(text, fontSize = LABEL_FONT_SIZE) {
      if (!text) return 0;
      const avgCharWidth = fontSize * 0.6;
      return text.length * avgCharWidth;
    }

    _calculateOptimalPadding() {
      if (!this.options.autoAdjustPadding) {
        return this.options.padding;
      }

      const padding = Object.assign({}, this.options.padding);
      
      const maxVal = this._maxValue();
      const yAxisLabel = Math.round(maxVal).toString();
      const yLabelWidth = this._estimateTextWidth(yAxisLabel, LABEL_FONT_SIZE);
      const requiredLeftPadding = MIN_PADDING_LEFT + yLabelWidth + 10;
      
      padding.left = Math.max(MIN_PADDING_LEFT, Math.min(MAX_PADDING_LEFT, requiredLeftPadding));

      if (this.data.labels && this.data.labels.length > 0) {
        const maxLabelLength = Math.max(...this.data.labels.map(l => l ? l.length : 0));
        if (maxLabelLength > 4) {
          padding.bottom = Math.max(padding.bottom, 90);
        }
        if (this.data.labels.length > LABEL_ROTATION_THRESHOLD) {
          padding.bottom = Math.max(padding.bottom, 100);
        }
      }

      return padding;
    }

    _chartArea() {
      const p = this._calculateOptimalPadding();
      return {
        x: p.left,
        y: p.top,
        width: this.width - p.left - p.right,
        height: this.height - p.top - p.bottom
      };
    }

    _init() {
      this.container.innerHTML = '';
      
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('width', this.width);
      this.svg.setAttribute('height', this.height);
      this.svg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
      this.svg.style.fontFamily = 'system-ui, -apple-system, sans-serif';
      
      this.container.appendChild(this.svg);
      this.render();
    }

    _maxValue() {
      if (!this.data.values || this.data.values.length === 0) return 0;
      return Math.max(...this.data.values);
    }

    _getColor(index) {
      const colors = this.options.colors;
      return colors[index % colors.length];
    }

    _createElement(tag, attrs = {}) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) {
        el.setAttribute(key, value);
      }
      return el;
    }

    _animate(attribute, from, to, element, duration, easing = null) {
      return new Promise(resolve => {
        if (!this.options.animate || duration === 0) {
          element.setAttribute(attribute, to);
          resolve();
          return;
        }

        const easeFn = easing || this._easing.bind(this);
        const startTime = performance.now();
        const animate = (currentTime) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easeProgress = easeFn(progress);
          const current = from + (to - from) * easeProgress;
          
          element.setAttribute(attribute, current);
          
          if (progress < 1) {
            requestAnimationFrame(animate);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(animate);
      });
    }

    _animateMulti(animations, duration) {
      return Promise.all(
        animations.map(a => this._animate(a.attribute, a.from, a.to, a.element, duration))
      );
    }

    _animatePathWithPoints(fromPoints, toPoints, path, duration, useSpline = true) {
      return new Promise(resolve => {
        if (!this.options.animate || duration === 0) {
          path.setAttribute('d', useSpline ? this._generateSplinePath(toPoints) : this._generateLinePath(toPoints));
          resolve();
          return;
        }

        const startTime = performance.now();
        const animate = (currentTime) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easeProgress = this._easing(progress);
          
          const interpolatedPoints = fromPoints.map((fp, i) => {
            const tp = toPoints[i] || fp;
            return {
              x: fp.x + (tp.x - fp.x) * easeProgress,
              y: fp.y + (tp.y - fp.y) * easeProgress
            };
          });
          
          path.setAttribute('d', useSpline ? this._generateSplinePath(interpolatedPoints) : this._generateLinePath(interpolatedPoints));
          
          if (progress < 1) {
            requestAnimationFrame(animate);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(animate);
      });
    }

    _generateSplinePath(points) {
      if (points.length === 0) return '';
      if (points.length === 1) {
        const p = points[0];
        return `M ${p.x} ${p.y}`;
      }
      
      let d = `M ${points[0].x} ${points[0].y}`;
      
      for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const tension = 0.3;
        const cpx1 = prev.x + (curr.x - prev.x) * tension;
        const cpx2 = curr.x - (curr.x - prev.x) * tension;
        d += ` C ${cpx1} ${prev.y}, ${cpx2} ${curr.y}, ${curr.x} ${curr.y}`;
      }
      
      return d;
    }

    _generateLinePath(points) {
      if (points.length === 0) return '';
      
      let d = `M ${points[0].x} ${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        d += ` L ${points[i].x} ${points[i].y}`;
      }
      return d;
    }

    _degToRad(degrees) {
      return degrees * Math.PI / 180;
    }

    _radToDeg(radians) {
      return radians * 180 / Math.PI;
    }

    _polarToCartesian(centerX, centerY, radius, angleDegrees) {
      const angleRad = this._degToRad(angleDegrees - 90);
      return {
        x: centerX + radius * Math.cos(angleRad),
        y: centerY + radius * Math.sin(angleRad)
      };
    }

    _calculatePieSlices(values) {
      const total = values.reduce((sum, v) => sum + v, 0);
      if (total === 0) {
        return values.map(() => ({ startAngle: 0, endAngle: 0, percentage: 0, value: 0 }));
      }

      const slices = [];
      let currentAngle = 0;

      values.forEach((value, i) => {
        const percentage = value / total;
        const sliceAngle = percentage * 360;
        const endAngle = currentAngle + sliceAngle;

        slices.push({
          index: i,
          value: value,
          percentage: percentage,
          startAngle: currentAngle,
          endAngle: endAngle,
          midAngle: currentAngle + sliceAngle / 2
        });

        currentAngle = endAngle;
      });

      return slices;
    }

    _createPiePath(centerX, centerY, radius, startAngle, endAngle, holeRadius = 0) {
      if (endAngle - startAngle <= 0.01) return '';
      
      const isFullCircle = endAngle - startAngle >= 359.99;
      
      const startOuter = this._polarToCartesian(centerX, centerY, radius, startAngle);
      const endOuter = this._polarToCartesian(centerX, centerY, radius, endAngle);
      const largeArcFlag = (endAngle - startAngle) > 180 ? 1 : 0;

      if (holeRadius > 0) {
        const startInner = this._polarToCartesian(centerX, centerY, holeRadius, startAngle);
        const endInner = this._polarToCartesian(centerX, centerY, holeRadius, endAngle);

        if (isFullCircle) {
          return `M ${centerX + radius} ${centerY}
                  A ${radius} ${radius} 0 1 1 ${centerX - radius} ${centerY}
                  A ${radius} ${radius} 0 1 1 ${centerX + radius} ${centerY}
                  M ${centerX + holeRadius} ${centerY}
                  A ${holeRadius} ${holeRadius} 0 1 0 ${centerX - holeRadius} ${centerY}
                  A ${holeRadius} ${holeRadius} 0 1 0 ${centerX + holeRadius} ${centerY} Z`;
        }

        return `M ${startOuter.x} ${startOuter.y}
                A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endOuter.x} ${endOuter.y}
                L ${endInner.x} ${endInner.y}
                A ${holeRadius} ${holeRadius} 0 ${largeArcFlag} 0 ${startInner.x} ${startInner.y} Z`;
      }

      if (isFullCircle) {
        return `M ${centerX + radius} ${centerY}
                A ${radius} ${radius} 0 1 1 ${centerX - radius} ${centerY}
                A ${radius} ${radius} 0 1 1 ${centerX + radius} ${centerY} Z`;
      }

      return `M ${centerX} ${centerY}
              L ${startOuter.x} ${startOuter.y}
              A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endOuter.x} ${endOuter.y} Z`;
    }

    _truncateLabel(label, maxWidth) {
      if (!label) return label;
      const labelWidth = this._estimateTextWidth(label);
      if (labelWidth <= maxWidth) return label;
      
      const ellipsis = '...';
      const ellipsisWidth = this._estimateTextWidth(ellipsis);
      const availableWidth = maxWidth - ellipsisWidth;
      
      let result = '';
      let currentWidth = 0;
      for (let i = 0; i < label.length && currentWidth < availableWidth; i++) {
        result += label[i];
        currentWidth = this._estimateTextWidth(result);
      }
      
      return result + ellipsis;
    }

    _renderBackground() {
      const area = this._chartArea();
      
      const rect = this._createElement('rect', {
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        fill: '#fafafa',
        rx: 4
      });
      this.svg.appendChild(rect);
    }

    _renderGrid() {
      if (!this.options.showGrid) return;
      
      const area = this._chartArea();
      const maxVal = this._maxValue();
      if (maxVal === 0) return;

      const gridGroup = this._createElement('g');
      
      const lines = 5;
      for (let i = 0; i <= lines; i++) {
        const y = area.y + area.height - (i / lines) * area.height;
        const value = (i / lines) * maxVal;
        
        const line = this._createElement('line', {
          x1: area.x,
          y1: y,
          x2: area.x + area.width,
          y2: y,
          stroke: '#e0e0e0',
          'stroke-width': 1,
          opacity: 0
        });
        gridGroup.appendChild(line);
        
        const label = this._createElement('text', {
          x: area.x - 10,
          y: y + 4,
          'text-anchor': 'end',
          fill: '#666',
          'font-size': LABEL_FONT_SIZE,
          opacity: 0
        });
        label.textContent = Math.round(value);
        gridGroup.appendChild(label);

        this._animate('opacity', 0, 1, line, this.options.duration * 0.3, this._easeOutCubic);
        this._animate('opacity', 0, 1, label, this.options.duration * 0.3, this._easeOutCubic);
      }
      
      this.svg.appendChild(gridGroup);
    }

    _renderTitle() {
      if (!this.options.title) return;
      
      const title = this._createElement('text', {
        x: this.width / 2,
        y: 25,
        'text-anchor': 'middle',
        fill: '#333',
        'font-size': '18',
        'font-weight': 'bold',
        opacity: 0
      });
      title.textContent = this.options.title;
      this.svg.appendChild(title);
      
      this._animate('opacity', 0, 1, title, this.options.duration * 0.3, this._easeOutCubic);
    }

    _renderLabels() {
      if (!this.options.showLabels || !this.data.labels) return;
      
      const area = this._chartArea();
      const labels = this.data.labels;
      const count = labels.length;
      if (count === 0) return;

      const barWidth = area.width / (count + 1);
      const shouldRotate = this.options.labelRotation === 'auto' && count > LABEL_ROTATION_THRESHOLD;
      const explicitRotation = typeof this.options.labelRotation === 'number' ? this.options.labelRotation : 0;
      const rotationAngle = shouldRotate ? -45 : explicitRotation;

      for (let i = 0; i < count; i++) {
        const x = area.x + barWidth * (i + 0.5);
        const baseY = area.y + area.height + 20;
        const y = rotationAngle !== 0 ? baseY + 15 : baseY;
        
        const displayLabel = this._truncateLabel(labels[i], MAX_LABEL_WIDTH);
        const hasEllipsis = displayLabel !== labels[i];
        
        const label = this._createElement('text', {
          x: x,
          y: y,
          'text-anchor': rotationAngle !== 0 ? 'end' : 'middle',
          fill: '#666',
          'font-size': LABEL_FONT_SIZE,
          opacity: 0
        });
        
        if (rotationAngle !== 0) {
          label.setAttribute('transform', `rotate(${rotationAngle}, ${x}, ${y})`);
        }
        
        label.textContent = displayLabel;
        
        if (hasEllipsis) {
          label.setAttribute('title', labels[i]);
          label.style.cursor = 'help';
        }
        
        this.svg.appendChild(label);
        
        this._animate('opacity', 0, 1, label, this.options.duration * 0.4, this._easeOutCubic);
      }
    }

    _getBarPositions() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return [];

      const maxVal = this._maxValue();
      const barWidth = area.width / (count * 2);
      const gap = barWidth / 2;

      return values.map((value, i) => {
        const x = area.x + gap + i * (barWidth + gap);
        const barHeight = maxVal > 0 ? (value / maxVal) * area.height : 0;
        const y = area.y + area.height - barHeight;
        
        return {
          x: x,
          y: y,
          width: barWidth,
          height: barHeight,
          centerX: x + barWidth / 2,
          centerY: y,
          value: value,
          index: i
        };
      });
    }

    _getLinePositions() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return [];

      const maxVal = this._maxValue();

      return values.map((value, i) => {
        const x = area.x + (area.width / (count > 1 ? count - 1 : 1)) * (count > 1 ? i : 0.5);
        const y = area.y + area.height - (maxVal > 0 ? (value / maxVal) * area.height : 0);
        
        return {
          x: x,
          y: y,
          value: value,
          index: i
        };
      });
    }

    _getCurrentPositions() {
      if (this._currentPositions) {
        return this._currentPositions;
      }
      
      if (this._previousType === 'bar') {
        return this._getBarPositions();
      } else if (this._previousType === 'line') {
        return this._getLinePositions();
      }
      
      const area = this._chartArea();
      return this.data.values.map((v, i) => ({
        x: area.x + area.width / 2,
        y: area.y + area.height,
        value: v,
        index: i
      }));
    }

    _renderBarChart() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return;

      const maxVal = this._maxValue();
      const barGroup = this._createElement('g');
      this.currentChartElements.push(barGroup);
      
      const targetPositions = this._getBarPositions();
      const startPositions = this._getCurrentPositions();

      const bars = [];
      const valueTexts = [];

      for (let i = 0; i < count; i++) {
        const target = targetPositions[i];
        const start = startPositions[i] || { x: target.x, y: area.y + area.height, width: target.width, height: 0 };
        
        const bar = this._createElement('rect', {
          x: start.x,
          y: area.y + area.height,
          width: target.width,
          height: 0,
          fill: this._getColor(i),
          rx: 4,
          'data-index': i,
          'data-value': target.value
        });
        
        bar.style.cursor = 'pointer';
        bar.addEventListener('mouseenter', () => {
          bar.setAttribute('fill', this._lightenColor(this._getColor(i), 0.15));
          this._animate('width', target.width, target.width * 1.08, bar, 150, this._easeOutCubic);
          this._animate('x', target.x, target.x - (target.width * 0.04), bar, 150, this._easeOutCubic);
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('fill', this._getColor(i));
          this._animate('width', target.width * 1.08, target.width, bar, 150, this._easeOutCubic);
          this._animate('x', target.x - (target.width * 0.04), target.x, bar, 150, this._easeOutCubic);
        });
        
        barGroup.appendChild(bar);
        bars.push({ element: bar, target, start });
        
        if (this.options.showValues) {
          const valueText = this._createElement('text', {
            x: target.centerX,
            y: area.y + area.height - 10,
            'text-anchor': 'middle',
            fill: '#333',
            'font-size': '12',
            'font-weight': 'bold',
            opacity: 0
          });
          valueText.textContent = target.value;
          barGroup.appendChild(valueText);
          valueTexts.push({ element: valueText, targetY: target.y - 10, startY: area.y + area.height - 10 });
        }
      }
      
      this.svg.appendChild(barGroup);

      const animations = [];
      bars.forEach(({ element, target, start }, i) => {
        const delay = i * 30;
        setTimeout(() => {
          this._animate('height', 0, target.height, element, this.options.duration * 0.7);
          this._animate('y', area.y + area.height, target.y, element, this.options.duration * 0.7);
        }, delay);
      });

      valueTexts.forEach(({ element, targetY, startY }, i) => {
        setTimeout(() => {
          this._animate('opacity', 0, 1, element, this.options.duration * 0.3, this._easeOutCubic);
          this._animate('y', startY, targetY, element, this.options.duration * 0.6);
        }, i * 30 + this.options.duration * 0.3);
      });

      this._currentPositions = targetPositions;
    }

    _renderLineChart() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return;

      const maxVal = this._maxValue();
      const lineGroup = this._createElement('g');
      this.currentChartElements.push(lineGroup);
      
      const targetPoints = this._getLinePositions();
      const startPoints = this._getCurrentPositions().map(p => ({ ...p, y: area.y + area.height }));
      
      const gradient = this._createElement('linearGradient', {
        id: 'lineGradient',
        x1: '0%',
        y1: '0%',
        x2: '0%',
        y2: '100%'
      });
      const stop1 = this._createElement('stop', {
        offset: '0%',
        'stop-color': this._getColor(0),
        'stop-opacity': '0.3'
      });
      const stop2 = this._createElement('stop', {
        offset: '100%',
        'stop-color': this._getColor(0),
        'stop-opacity': '0'
      });
      gradient.appendChild(stop1);
      gradient.appendChild(stop2);
      this.svg.appendChild(gradient);

      const generateAreaPath = (points) => {
        if (points.length === 0) return '';
        return `M ${points[0].x} ${area.y + area.height} ` +
          points.map(p => `L ${p.x} ${p.y}`).join(' ') +
          ` L ${points[points.length - 1].x} ${area.y + area.height} Z`;
      };

      const areaPath = this._createElement('path', {
        d: generateAreaPath(startPoints),
        fill: 'url(#lineGradient)',
        opacity: 0
      });
      lineGroup.appendChild(areaPath);

      const path = this._createElement('path', {
        d: count === 1 ? `M ${startPoints[0].x} ${startPoints[0].y} L ${startPoints[0].x} ${startPoints[0].y}` : this._generateSplinePath(startPoints),
        fill: 'none',
        stroke: this._getColor(0),
        'stroke-width': 3,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: 0
      });
      lineGroup.appendChild(path);

      const circles = [];
      const valueTexts = [];

      targetPoints.forEach((point, i) => {
        const startPoint = startPoints[i] || { x: point.x, y: area.y + area.height };
        
        const circle = this._createElement('circle', {
          cx: startPoint.x,
          cy: startPoint.y,
          r: 0,
          fill: 'white',
          stroke: this._getColor(i),
          'stroke-width': 3,
          'data-index': i,
          'data-value': point.value
        });
        
        circle.style.cursor = 'pointer';
        circle.addEventListener('mouseenter', () => {
          this._animate('r', 5, 8, circle, 200, this._easeOutCubic);
        });
        circle.addEventListener('mouseleave', () => {
          this._animate('r', 8, 5, circle, 200, this._easeOutCubic);
        });
        
        lineGroup.appendChild(circle);
        circles.push({ element: circle, target: point, start: startPoint });
      });

      if (this.options.showValues) {
        targetPoints.forEach((point, i) => {
          const startPoint = startPoints[i] || { x: point.x, y: area.y + area.height };
          
          const valueText = this._createElement('text', {
            x: point.x,
            y: startPoint.y - 25,
            'text-anchor': 'middle',
            fill: '#333',
            'font-size': '12',
            'font-weight': 'bold',
            opacity: 0
          });
          valueText.textContent = point.value;
          lineGroup.appendChild(valueText);
          valueTexts.push({ element: valueText, targetY: point.y - 15, startY: startPoint.y - 25 });
        });
      }

      this.svg.appendChild(lineGroup);

      this._animate('opacity', 0, 1, path, this.options.duration * 0.4, this._easeOutCubic);
      this._animate('opacity', 0, 0.8, areaPath, this.options.duration * 0.4, this._easeOutCubic);

      if (count === 1) {
        const p = targetPoints[0];
        const startP = startPoints[0];
        this._animatePathWithPoints(
          [{ x: startP.x, y: area.y + area.height }],
          [{ x: p.x, y: p.y }],
          path,
          this.options.duration,
          false
        );
      } else {
        this._animatePathWithPoints(startPoints, targetPoints, path, this.options.duration, true);
      }

      this._animatePathAttribute(generateAreaPath(startPoints), generateAreaPath(targetPoints), areaPath, this.options.duration);

      circles.forEach(({ element, target, start }, i) => {
        setTimeout(() => {
          this._animate('r', 0, 5, element, this.options.duration * 0.5);
          this._animate('cy', start.y, target.y, element, this.options.duration * 0.6);
        }, i * 40 + this.options.duration * 0.2);
      });

      valueTexts.forEach(({ element, targetY, startY }, i) => {
        setTimeout(() => {
          this._animate('opacity', 0, 1, element, this.options.duration * 0.4, this._easeOutCubic);
          this._animate('y', startY, targetY, element, this.options.duration * 0.5);
        }, i * 40 + this.options.duration * 0.4);
      });

      this._currentPositions = targetPoints;
    }

    _renderPieChart() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return;

      const pieGroup = this._createElement('g');
      this.currentChartElements.push(pieGroup);

      const centerX = area.x + area.width / 2;
      const centerY = area.y + area.height / 2;
      const radius = Math.min(area.width, area.height) * PIE_RADIUS_RATIO;
      const holeRadius = (this.options.pieHoleRatio || PIE_HOLE_RATIO) * radius;

      const slices = this._calculatePieSlices(values);
      const self = this;

      const animateSlices = [];

      slices.forEach((slice, i) => {
        const color = this._getColor(i);
        const explodeDistance = this.options.pieExplodeDistance || 0;
        
        const midAngle = slice.midAngle;
        const explodeX = explodeDistance * Math.cos(this._degToRad(midAngle - 90));
        const explodeY = explodeDistance * Math.sin(this._degToRad(midAngle - 90));

        const path = this._createElement('path', {
          d: this._createPiePath(centerX, centerY, radius, 0, 0.1, holeRadius),
          fill: color,
          stroke: 'white',
          'stroke-width': 2,
          'data-index': i,
          'data-value': slice.value,
          'data-percentage': slice.percentage,
          cursor: 'pointer'
        });

        const isExploded = false;
        
        path.addEventListener('mouseenter', function() {
          if (!isExploded) {
            const explodeX = PIE_EXPLODE_DISTANCE * Math.cos(self._degToRad(midAngle - 90));
            const explodeY = PIE_EXPLODE_DISTANCE * Math.sin(self._degToRad(midAngle - 90));
            const newD = self._createPiePath(
              centerX + explodeX, 
              centerY + explodeY, 
              radius, 
              slice.startAngle, 
              slice.endAngle, 
              holeRadius
            );
            path.setAttribute('d', newD);
          }
          path.setAttribute('fill', self._lightenColor(color, 0.1));
        });

        path.addEventListener('mouseleave', function() {
          if (!isExploded) {
            const newD = self._createPiePath(centerX, centerY, radius, slice.startAngle, slice.endAngle, holeRadius);
            path.setAttribute('d', newD);
          }
          path.setAttribute('fill', color);
        });

        pieGroup.appendChild(path);
        animateSlices.push({
          element: path,
          slice: slice,
          centerX: centerX,
          centerY: centerY,
          radius: radius,
          holeRadius: holeRadius,
          explodeX: explodeX,
          explodeY: explodeY
        });
      });

      if (this.options.showLabels && labels) {
        slices.forEach((slice, i) => {
          const labelRadius = radius + 35;
          const labelPos = this._polarToCartesian(centerX, centerY, labelRadius, slice.midAngle);
          
          const label = this._createElement('text', {
            x: labelPos.x,
            y: labelPos.y,
            'text-anchor': 'middle',
            fill: '#333',
            'font-size': '12',
            'font-weight': '600',
            opacity: 0
          });
          label.textContent = labels[i] || '';
          pieGroup.appendChild(label);

          if (this.options.showValues) {
            const valuePos = this._polarToCartesian(centerX, centerY, labelRadius + 16, slice.midAngle);
            const valueText = this._createElement('text', {
              x: valuePos.x,
              y: valuePos.y,
              'text-anchor': 'middle',
              fill: '#666',
              'font-size': '11',
              opacity: 0
            });
            const percentage = (slice.percentage * 100).toFixed(1) + '%';
            valueText.textContent = `${slice.value} (${percentage})`;
            pieGroup.appendChild(valueText);

            setTimeout(() => {
              this._animate('opacity', 0, 1, valueText, this.options.duration * 0.3, this._easeOutCubic);
            }, this.options.duration * 0.6 + i * 30);
          }

          setTimeout(() => {
            this._animate('opacity', 0, 1, label, this.options.duration * 0.3, this._easeOutCubic);
          }, this.options.duration * 0.5 + i * 30);
        });
      }

      if (holeRadius > 0) {
        const innerCircle = this._createElement('circle', {
          cx: centerX,
          cy: centerY,
          r: holeRadius,
          fill: '#fafafa'
        });
        pieGroup.appendChild(innerCircle);
      }

      this.svg.appendChild(pieGroup);

      if (this.options.animate) {
        const startTime = performance.now();
        const duration = this.options.duration;

        const animate = (currentTime) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easeProgress = this._easeOutCubic(progress);

          animateSlices.forEach(({ element, slice, centerX, centerY, radius, holeRadius }, i) => {
            const sliceProgress = Math.max(0, Math.min(1, (progress * 1.2 - i * 0.05)));
            const targetStartAngle = slice.startAngle;
            const targetEndAngle = slice.startAngle + (slice.endAngle - slice.startAngle) * sliceProgress;
            
            if (targetEndAngle > targetStartAngle + 0.1) {
              const d = this._createPiePath(centerX, centerY, radius, targetStartAngle, targetEndAngle, holeRadius);
              element.setAttribute('d', d);
            }
          });

          if (progress < 1) {
            requestAnimationFrame(animate);
          }
        };

        requestAnimationFrame(animate);
      } else {
        animateSlices.forEach(({ element, slice, centerX, centerY, radius, holeRadius }) => {
          const d = this._createPiePath(centerX, centerY, radius, slice.startAngle, slice.endAngle, holeRadius);
          element.setAttribute('d', d);
        });
      }

      this._currentPositions = slices.map(s => ({
        x: centerX,
        y: centerY,
        value: s.value,
        index: s.index
      }));
    }

    _renderRadarChart() {
      const area = this._chartArea();
      const { values, labels } = this.data;
      const count = values.length;
      if (count === 0) return;

      const radarGroup = this._createElement('g');
      this.currentChartElements.push(radarGroup);

      const centerX = area.x + area.width / 2;
      const centerY = area.y + area.height / 2;
      const radius = Math.min(area.width, area.height) * 0.4;
      const levels = this.options.radarLevels || RADAR_LEVELS;
      const maxVal = this._maxValue();

      if (this.options.showGrid) {
        for (let level = 1; level <= levels; level++) {
          const levelRadius = (radius / levels) * level;
          const levelPoints = [];
          
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * 360 - 90;
            const pos = this._polarToCartesian(centerX, centerY, levelRadius, angle);
            levelPoints.push(pos);
          }
          levelPoints.push(levelPoints[0]);

          const levelPath = this._createElement('path', {
            d: this._generateLinePath(levelPoints),
            fill: 'none',
            stroke: '#e0e0e0',
            'stroke-width': 1,
            opacity: 0
          });
          radarGroup.appendChild(levelPath);

          const labelAngle = 0;
          const labelPos = this._polarToCartesian(centerX, centerY, levelRadius, labelAngle);
          const levelValue = (maxVal / levels) * level;
          
          const levelLabel = this._createElement('text', {
            x: labelPos.x + 8,
            y: labelPos.y + 4,
            'text-anchor': 'start',
            fill: '#999',
            'font-size': '10',
            opacity: 0
          });
          levelLabel.textContent = Math.round(levelValue);
          radarGroup.appendChild(levelLabel);

          setTimeout(() => {
            this._animate('opacity', 0, 1, levelPath, this.options.duration * 0.3, this._easeOutCubic);
            this._animate('opacity', 0, 1, levelLabel, this.options.duration * 0.3, this._easeOutCubic);
          }, 50);
        }

        for (let i = 0; i < count; i++) {
          const angle = (i / count) * 360 - 90;
          const outerPos = this._polarToCartesian(centerX, centerY, radius, angle);

          const axisLine = this._createElement('line', {
            x1: centerX,
            y1: centerY,
            x2: outerPos.x,
            y2: outerPos.y,
            stroke: '#e0e0e0',
            'stroke-width': 1,
            opacity: 0
          });
          radarGroup.appendChild(axisLine);

          setTimeout(() => {
            this._animate('opacity', 0, 1, axisLine, this.options.duration * 0.3, this._easeOutCubic);
          }, 50);
        }
      }

      if (this.options.showLabels && labels) {
        const labelRadius = radius + 25;
        
        labels.forEach((label, i) => {
          const angle = (i / count) * 360 - 90;
          const labelPos = this._polarToCartesian(centerX, centerY, labelRadius, angle);
          
          const displayLabel = this._truncateLabel(label, 40);
          
          const labelText = this._createElement('text', {
            x: labelPos.x,
            y: labelPos.y,
            'text-anchor': 'middle',
            fill: '#333',
            'font-size': '12',
            'font-weight': '600',
            opacity: 0
          });
          labelText.textContent = displayLabel;
          
          if (displayLabel !== label) {
            labelText.setAttribute('title', label);
          }
          
          radarGroup.appendChild(labelText);

          setTimeout(() => {
            this._animate('opacity', 0, 1, labelText, this.options.duration * 0.3, this._easeOutCubic);
          }, this.options.duration * 0.3);
        });
      }

      const dataPoints = values.map((value, i) => {
        const angle = (i / count) * 360 - 90;
        const targetRadius = maxVal > 0 ? (value / maxVal) * radius : 0;
        const targetPos = this._polarToCartesian(centerX, centerY, targetRadius, angle);
        
        return {
          index: i,
          value: value,
          angle: angle,
          targetRadius: targetRadius,
          targetPos: targetPos,
          startPos: { x: centerX, y: centerY }
        };
      });

      const areaPoints = dataPoints.map(p => p.startPos);
      areaPoints.push(areaPoints[0]);

      const areaPath = this._createElement('path', {
        d: this._generateLinePath(areaPoints),
        fill: this._getColor(0),
        opacity: 0.2
      });
      radarGroup.appendChild(areaPath);

      const linePoints = dataPoints.map(p => p.startPos);
      linePoints.push(linePoints[0]);

      const dataLine = this._createElement('path', {
        d: this._generateLinePath(linePoints),
        fill: 'none',
        stroke: this._getColor(0),
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      });
      radarGroup.appendChild(dataLine);

      const circles = [];
      dataPoints.forEach((point, i) => {
        const circle = this._createElement('circle', {
          cx: point.startPos.x,
          cy: point.startPos.y,
          r: 0,
          fill: 'white',
          stroke: this._getColor(i),
          'stroke-width': 2.5,
          'data-index': i,
          'data-value': point.value,
          cursor: 'pointer'
        });

        const self = this;
        const targetPos = point.targetPos;
        const color = this._getColor(i);
        
        circle.addEventListener('mouseenter', function() {
          self._animate('r', 5, 7, circle, 150, self._easeOutCubic);
          circle.setAttribute('fill', self._lightenColor(color, 0.2));
        });
        circle.addEventListener('mouseleave', function() {
          self._animate('r', 7, 5, circle, 150, self._easeOutCubic);
          circle.setAttribute('fill', 'white');
        });

        radarGroup.appendChild(circle);
        circles.push({ element: circle, point: point, targetPos: targetPos });
      });

      if (this.options.showValues) {
        dataPoints.forEach((point, i) => {
          const valueText = this._createElement('text', {
            x: point.targetPos.x,
            y: point.targetPos.y - 12,
            'text-anchor': 'middle',
            fill: '#333',
            'font-size': '11',
            'font-weight': 'bold',
            opacity: 0
          });
          valueText.textContent = point.value;
          radarGroup.appendChild(valueText);

          setTimeout(() => {
            this._animate('opacity', 0, 1, valueText, this.options.duration * 0.3, this._easeOutCubic);
          }, this.options.duration * 0.6 + i * 20);
        });
      }

      this.svg.appendChild(radarGroup);

      if (this.options.animate) {
        const startTime = performance.now();
        const duration = this.options.duration;

        const animate = (currentTime) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easeProgress = this._easing(progress);

          const currentPoints = dataPoints.map((point, i) => {
            const currentRadius = point.targetRadius * easeProgress;
            return this._polarToCartesian(centerX, centerY, currentRadius, point.angle);
          });
          currentPoints.push(currentPoints[0]);

          areaPath.setAttribute('d', this._generateLinePath(currentPoints));
          dataLine.setAttribute('d', this._generateLinePath(currentPoints));

          circles.forEach(({ element, targetPos }, i) => {
            const delayProgress = Math.max(0, Math.min(1, easeProgress * 1.3 - i * 0.05));
            const currentX = centerX + (targetPos.x - centerX) * delayProgress;
            const currentY = centerY + (targetPos.y - centerY) * delayProgress;
            
            element.setAttribute('cx', currentX);
            element.setAttribute('cy', currentY);
            
            if (delayProgress > 0.3) {
              this._animate('r', 0, 5, element, 100, this._easeOutCubic);
            }
          });

          if (progress < 1) {
            requestAnimationFrame(animate);
          }
        };

        requestAnimationFrame(animate);
      } else {
        const finalPoints = dataPoints.map(p => p.targetPos);
        finalPoints.push(finalPoints[0]);
        
        areaPath.setAttribute('d', this._generateLinePath(finalPoints));
        dataLine.setAttribute('d', this._generateLinePath(finalPoints));

        circles.forEach(({ element, targetPos }) => {
          element.setAttribute('cx', targetPos.x);
          element.setAttribute('cy', targetPos.y);
          element.setAttribute('r', 5);
        });
      }

      this._currentPositions = dataPoints.map(p => ({
        x: p.targetPos.x,
        y: p.targetPos.y,
        value: p.value,
        index: p.index
      }));
    }

    _animatePathAttribute(fromD, toD, path, duration) {
      if (!this.options.animate || duration === 0) {
        path.setAttribute('d', toD);
        return;
      }

      const fromPoints = this._parsePathToPoints(fromD);
      const toPoints = this._parsePathToPoints(toD);
      
      if (fromPoints.length === 0 || toPoints.length === 0) {
        path.setAttribute('d', toD);
        return;
      }

      const area = this._chartArea();
      const startTime = performance.now();
      const animate = (currentTime) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easeProgress = this._easing(progress);
        
        const interpolated = fromPoints.map((fp, i) => {
          const tp = toPoints[i] || fp;
          return {
            x: fp.x + (tp.x - fp.x) * easeProgress,
            y: fp.y + (tp.y - fp.y) * easeProgress
          };
        });
        
        const newD = `M ${interpolated[0].x} ${area.y + area.height} ` +
          interpolated.map(p => `L ${p.x} ${p.y}`).join(' ') +
          ` L ${interpolated[interpolated.length - 1].x} ${area.y + area.height} Z`;
        
        path.setAttribute('d', newD);
        
        if (progress < 1) {
          requestAnimationFrame(animate);
        }
      };
      requestAnimationFrame(animate);
    }

    _parsePathToPoints(d) {
      const matches = d.match(/[ML]\s*([\d.]+)\s+([\d.]+)/g) || [];
      return matches.map(m => {
        const parts = m.split(/\s+/);
        return { x: parseFloat(parts[1]), y: parseFloat(parts[2]) };
      });
    }

    _lightenColor(hex, amount) {
      const num = parseInt(hex.replace('#', ''), 16);
      const amt = Math.round(2.55 * amount * 100);
      const R = Math.min(255, (num >> 16) + amt);
      const G = Math.min(255, ((num >> 8) & 0x00FF) + amt);
      const B = Math.min(255, (num & 0x0000FF) + amt);
      return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
    }

    _clearChartElements() {
      this.currentChartElements.forEach(el => {
        if (el.parentNode) {
          el.style.opacity = '0';
          el.style.transition = 'opacity 0.3s ease';
          setTimeout(() => {
            if (el.parentNode) {
              el.parentNode.removeChild(el);
            }
          }, 300);
        }
      });
      this.currentChartElements = [];
      
      const gradient = this.svg.querySelector('#lineGradient');
      if (gradient) {
        setTimeout(() => {
          if (gradient.parentNode) {
            gradient.parentNode.removeChild(gradient);
          }
        }, 300);
      }
    }

    _clearAllNonChartElements() {
      const children = Array.from(this.svg.children);
      children.forEach(child => {
        if (!this.currentChartElements.includes(child) && child.tagName !== 'defs') {
          child.style.opacity = '0';
          child.style.transition = 'opacity 0.2s ease';
          setTimeout(() => {
            if (child.parentNode) {
              child.parentNode.removeChild(child);
            }
          }, 200);
        }
      });
    }

    render() {
      this._clearChartElements();
      this._clearAllNonChartElements();
      
      this._renderBackground();
      
      if (this.type === 'bar' || this.type === 'line') {
        this._renderGrid();
        this._renderTitle();
        this._renderLabels();
      } else {
        this._renderTitle();
      }
      
      if (this.type === 'bar') {
        this._renderBarChart();
      } else if (this.type === 'line') {
        this._renderLineChart();
      } else if (this.type === 'pie') {
        this._renderPieChart();
      } else if (this.type === 'radar') {
        this._renderRadarChart();
      }
      
      this._previousType = this.type;
    }

    setType(type) {
      if (this.type === type) return;
      
      this._previousType = this.type;
      this.type = type;
      this.render();
    }

    updateData(newData) {
      if (!newData || !newData.values) return;
      
      this._previousType = this.type;
      this.data = newData;
      this.render();
    }

    getSVG() {
      const clone = this.svg.cloneNode(true);
      return clone.outerHTML;
    }

    destroy() {
      this._clearChartElements();
      if (this.svg && this.svg.parentNode) {
        this.svg.parentNode.removeChild(this.svg);
      }
      this.svg = null;
      this.container = null;
    }
  }

  ChartLib.VERSION = '1.2.0';

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChartLib;
  } else if (typeof define === 'function' && define.amd) {
    define(function() { return ChartLib; });
  } else {
    global.ChartLib = ChartLib;
  }

})(typeof window !== 'undefined' ? window : this);
