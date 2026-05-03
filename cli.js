#!/usr/bin/env node

'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_COLORS = [
  '#FF5722', '#2196F3', '#4CAF50', '#9C27B0', '#FF9800',
  '#00BCD4', '#E91E63', '#3F51B5', '#8BC34A', '#673AB7'
];

const DEFAULT_PADDING = { top: 60, right: 40, bottom: 80, left: 60 };
const MIN_PADDING_LEFT = 40;
const MAX_PADDING_LEFT = 120;
const LABEL_FONT_SIZE = 12;
const LABEL_ROTATION_THRESHOLD = 8;
const MAX_LABEL_WIDTH = 50;
const PIE_RADIUS_RATIO = 0.38;
const PIE_HOLE_RATIO = 0;
const PIE_EXPLODE_DISTANCE = 10;
const RADAR_LEVELS = 5;

function estimateTextWidth(text, fontSize = LABEL_FONT_SIZE) {
  if (!text) return 0;
  const avgCharWidth = fontSize * 0.6;
  return text.length * avgCharWidth;
}

function truncateLabel(label, maxWidth) {
  if (!label) return label;
  const labelWidth = estimateTextWidth(label);
  if (labelWidth <= maxWidth) return label;
  
  const ellipsis = '...';
  const ellipsisWidth = estimateTextWidth(ellipsis);
  const availableWidth = maxWidth - ellipsisWidth;
  
  let result = '';
  let currentWidth = 0;
  for (let i = 0; i < label.length && currentWidth < availableWidth; i++) {
    result += label[i];
    currentWidth = estimateTextWidth(result);
  }
  
  return result + ellipsis;
}

function calculateOptimalPadding(data, basePadding, autoAdjust = true) {
  if (!autoAdjust) {
    return Object.assign({}, basePadding);
  }

  const padding = Object.assign({}, basePadding);
  
  const maxVal = Math.max(...data.values, 1);
  const yAxisLabel = Math.round(maxVal).toString();
  const yLabelWidth = estimateTextWidth(yAxisLabel, LABEL_FONT_SIZE);
  const requiredLeftPadding = MIN_PADDING_LEFT + yLabelWidth + 10;
  
  padding.left = Math.max(MIN_PADDING_LEFT, Math.min(MAX_PADDING_LEFT, requiredLeftPadding));

  if (data.labels && data.labels.length > 0) {
    const maxLabelLength = Math.max(...data.labels.map(l => l ? l.length : 0));
    if (maxLabelLength > 4) {
      padding.bottom = Math.max(padding.bottom, 90);
    }
    if (data.labels.length > LABEL_ROTATION_THRESHOLD) {
      padding.bottom = Math.max(padding.bottom, 100);
    }
  }

  return padding;
}

function degToRad(degrees) {
  return degrees * (Math.PI / 180);
}

function polarToCartesian(centerX, centerY, radius, angleInDegrees) {
  const angleInRadians = degToRad(angleInDegrees - 90);
  return {
    x: centerX + (radius * Math.cos(angleInRadians)),
    y: centerY + (radius * Math.sin(angleInRadians))
  };
}

function calculatePieSlices(values) {
  const total = values.reduce((sum, val) => sum + val, 0);
  const slices = [];
  let currentAngle = 0;
  
  values.forEach((value, i) => {
    const percentage = total > 0 ? value / total : 0;
    const angle = percentage * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    
    slices.push({
      index: i,
      value,
      percentage,
      startAngle,
      endAngle,
      angle,
      midAngle: startAngle + angle / 2
    });
    
    currentAngle = endAngle;
  });
  
  return slices;
}

function createPiePath(cx, cy, outerRadius, startAngle, endAngle, innerRadius = 0) {
  if (startAngle === endAngle) return '';
  
  const start = polarToCartesian(cx, cy, outerRadius, endAngle);
  const end = polarToCartesian(cx, cy, outerRadius, startAngle);
  
  const largeArcFlag = (endAngle - startAngle) > 180 ? 1 : 0;
  
  let d = '';
  
  if (innerRadius > 0) {
    const innerStart = polarToCartesian(cx, cy, innerRadius, endAngle);
    const innerEnd = polarToCartesian(cx, cy, innerRadius, startAngle);
    
    d = [
      'M', start.x, start.y,
      'A', outerRadius, outerRadius, 0, largeArcFlag, 0, end.x, end.y,
      'L', innerEnd.x, innerEnd.y,
      'A', innerRadius, innerRadius, 0, largeArcFlag, 1, innerStart.x, innerStart.y,
      'Z'
    ].join(' ');
  } else {
    d = [
      'M', cx, cy,
      'L', start.x, start.y,
      'A', outerRadius, outerRadius, 0, largeArcFlag, 0, end.x, end.y,
      'Z'
    ].join(' ');
  }
  
  return d;
}

function parseArgs(args) {
  const options = {
    type: 'bar',
    width: 800,
    height: 400,
    output: null,
    title: '',
    colors: [...DEFAULT_COLORS],
    showGrid: true,
    showLabels: true,
    showValues: true,
    help: false,
    version: false,
    input: null,
    autoAdjustPadding: true
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    if (arg === '--help' || arg === '-help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--version' || arg === '-v') {
      options.version = true;
    } else if (arg === '--type' || arg === '-t') {
      options.type = args[++i] || 'bar';
    } else if (arg === '--width' || arg === '-w') {
      options.width = parseInt(args[++i]) || 800;
    } else if (arg === '--height') {
      if (!args[i + 1] || args[i + 1].startsWith('-')) {
        options.help = true;
      } else {
        options.height = parseInt(args[++i]) || 400;
      }
    } else if (arg === '--output' || arg === '-o') {
      options.output = args[++i];
    } else if (arg === '--title') {
      options.title = args[++i] || '';
    } else if (arg === '--colors') {
      const colorStr = args[++i];
      if (colorStr) {
        options.colors = colorStr.split(',').map(c => c.trim());
      }
    } else if (arg === '--no-grid') {
      options.showGrid = false;
    } else if (arg === '--no-labels') {
      options.showLabels = false;
    } else if (arg === '--no-values') {
      options.showValues = false;
    } else if (arg === '--no-auto-padding') {
      options.autoAdjustPadding = false;
    } else if (!arg.startsWith('-') && !options.input) {
      options.input = arg;
    }
  }

  return options;
}

function validateCSVHeaders(headers) {
  const errors = [];
  const warnings = [];
  
  if (!headers || headers.length === 0) {
    return { valid: false, errors: ['CSV 文件没有列名'], warnings: [] };
  }

  const nonEmptyHeaders = headers.filter(h => h.trim() !== '');
  if (nonEmptyHeaders.length === 0) {
    return { valid: false, errors: ['所有列名都是空的'], warnings: [] };
  }

  const emptyColumnIndices = [];
  headers.forEach((h, i) => {
    if (h.trim() === '') {
      emptyColumnIndices.push(i + 1);
    }
  });
  
  if (emptyColumnIndices.length > 0) {
    warnings.push(`第 ${emptyColumnIndices.join(', ')} 列的列名为空`);
  }

  const headerCounts = {};
  headers.forEach((h, i) => {
    const normalized = h.trim().toLowerCase();
    if (normalized === '') return;
    
    if (headerCounts[normalized]) {
      headerCounts[normalized].push(i + 1);
    } else {
      headerCounts[normalized] = [i + 1];
    }
  });

  for (const [header, positions] of Object.entries(headerCounts)) {
    if (positions.length > 1) {
      errors.push(`重复的列名 "${header}" 出现在第 ${positions.join(', ')} 列`);
    }
  }

  const requiredColumns = ['label', 'value'];
  const normalizedHeaders = headers.map(h => h.trim().toLowerCase());
  
  for (const required of requiredColumns) {
    if (!normalizedHeaders.includes(required)) {
      errors.push(`缺少必需的列名: "${required}"`);
    }
  }

  const availableColumns = nonEmptyHeaders.map(h => `"${h}"`).join(', ');
  const contextMessage = `检测到的列名: ${availableColumns}`;

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    contextMessage
  };
}

function parseCSV(csvContent) {
  const lines = csvContent.trim().split('\n');
  
  if (lines.length < 2) {
    throw new Error('CSV 文件至少需要包含标题行和一行数据。检测到 ' + lines.length + ' 行。');
  }

  const rawHeaders = lines[0].split(',').map(h => h.trim());
  
  const validation = validateCSVHeaders(rawHeaders);
  
  if (validation.warnings.length > 0) {
    console.warn('\n⚠️  CSV 警告:');
    validation.warnings.forEach(w => console.warn(`   - ${w}`));
  }
  
  if (!validation.valid) {
    let errorMessage = 'CSV 列名校验失败:\n';
    validation.errors.forEach(e => errorMessage += `   - ${e}\n`);
    if (validation.contextMessage) {
      errorMessage += `\n   ${validation.contextMessage}`;
      errorMessage += `\n   必需的列名: "label", "value"`;
    }
    throw new Error(errorMessage);
  }

  const headers = rawHeaders.map(h => h.trim());
  const labelIndex = headers.findIndex(h => h.toLowerCase() === 'label');
  const valueIndex = headers.findIndex(h => h.toLowerCase() === 'value');

  const labels = [];
  const values = [];
  const rowErrors = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    
    if (line === '') {
      continue;
    }

    const columns = line.split(',').map(c => c.trim());
    
    if (columns.length < 2) {
      rowErrors.push(`第 ${i + 1} 行: 列数不足 (需要至少 2 列，实际 ${columns.length} 列)`);
      continue;
    }

    const labelValue = columns[labelIndex];
    if (labelValue === undefined || labelValue === null || labelValue === '') {
      rowErrors.push(`第 ${i + 1} 行: label 列的值为空`);
      continue;
    }

    const valueStr = columns[valueIndex];
    if (valueStr === undefined || valueStr === null || valueStr === '') {
      rowErrors.push(`第 ${i + 1} 行: value 列的值为空`);
      continue;
    }

    const val = parseFloat(valueStr);
    if (isNaN(val)) {
      rowErrors.push(`第 ${i + 1} 行: value 列 "${valueStr}" 不是有效数字`);
      continue;
    }

    if (val < 0) {
      rowErrors.push(`第 ${i + 1} 行: value 列不能为负数 (${val})`);
      continue;
    }

    labels.push(labelValue);
    values.push(val);
  }

  if (rowErrors.length > 0) {
    console.warn('\n⚠️  数据行警告 (已跳过这些行):');
    rowErrors.slice(0, 10).forEach(e => console.warn(`   - ${e}`));
    if (rowErrors.length > 10) {
      console.warn(`   ... 还有 ${rowErrors.length - 10} 个警告`);
    }
  }

  if (labels.length === 0 || values.length === 0) {
    throw new Error('CSV 文件中没有有效数据行。请检查数据格式。');
  }

  return { labels, values };
}

function generateSplinePath(points) {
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

function generateSVG(data, options) {
  const { type, width, height, title, colors, showGrid, showLabels, showValues, autoAdjustPadding } = options;
  
  let svg = '';
  
  svg += `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n`;
  svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n`;
  svg += `  <defs>\n`;
  svg += `    <linearGradient id="lineGradient" x1="0%" y1="0%" x2="0%" y2="100%">\n`;
  svg += `      <stop offset="0%" style="stop-color:${colors[0]};stop-opacity:0.3" />\n`;
  svg += `      <stop offset="100%" style="stop-color:${colors[0]};stop-opacity:0" />\n`;
  svg += `    </linearGradient>\n`;
  svg += `  </defs>\n`;

  if (type === 'pie' || type === 'radar') {
    const centerX = width / 2;
    const centerY = height / 2;
    
    if (type === 'pie') {
      const minDim = Math.min(width, height);
      const outerRadius = minDim * PIE_RADIUS_RATIO;
      const innerRadius = outerRadius * PIE_HOLE_RATIO;
      const total = data.values.reduce((sum, val) => sum + val, 0);
      
      svg += `  <rect x="0" y="0" width="${width}" height="${height}" fill="#fafafa" rx="4" />\n`;
      
      if (title) {
        svg += `  <text x="${centerX}" y="30" text-anchor="middle" fill="#333" font-size="18" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${title}</text>\n`;
      }
      
      const slices = calculatePieSlices(data.values);
      
      slices.forEach((slice, i) => {
        const color = colors[i % colors.length];
        const path = createPiePath(centerX, centerY, outerRadius, slice.startAngle, slice.endAngle, innerRadius);
        svg += `  <path d="${path}" fill="${color}" stroke="white" stroke-width="2" />\n`;
        
        if (showLabels && slice.percentage > 0.05) {
          const labelRadius = outerRadius + 30;
          const labelPos = polarToCartesian(centerX, centerY, labelRadius, slice.midAngle);
          const displayLabel = truncateLabel(data.labels[i], MAX_LABEL_WIDTH);
          const percentageText = (slice.percentage * 100).toFixed(1) + '%';
          
          svg += `  <text x="${labelPos.x}" y="${labelPos.y}" text-anchor="middle" fill="#666" font-size="11" font-family="system-ui, -apple-system, sans-serif">${displayLabel}</text>\n`;
          if (showValues) {
            svg += `  <text x="${labelPos.x}" y="${labelPos.y + 14}" text-anchor="middle" fill="#333" font-size="10" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${data.values[i]} (${percentageText})</text>\n`;
          }
        }
      });
      
    } else if (type === 'radar') {
      const minDim = Math.min(width, height);
      const maxRadius = minDim * 0.35;
      const maxValue = Math.max(...data.values, 1);
      const count = data.labels.length;
      
      svg += `  <rect x="0" y="0" width="${width}" height="${height}" fill="#fafafa" rx="4" />\n`;
      
      if (title) {
        svg += `  <text x="${centerX}" y="30" text-anchor="middle" fill="#333" font-size="18" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${title}</text>\n`;
      }
      
      for (let level = 1; level <= RADAR_LEVELS; level++) {
        const radius = maxRadius * (level / RADAR_LEVELS);
        const levelValue = maxValue * (level / RADAR_LEVELS);
        let pathPoints = [];
        
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * 360 - 90;
          const pos = polarToCartesian(centerX, centerY, radius, angle);
          pathPoints.push(`${pos.x},${pos.y}`);
        }
        
        svg += `  <polygon points="${pathPoints.join(' ')}" fill="none" stroke="#e0e0e0" stroke-width="1" />\n`;
        
        if (showGrid) {
          const valuePos = polarToCartesian(centerX, centerY, radius + 5, -90);
          svg += `  <text x="${valuePos.x}" y="${valuePos.y}" text-anchor="end" fill="#999" font-size="10" font-family="system-ui, -apple-system, sans-serif">${Math.round(levelValue)}</text>\n`;
        }
      }
      
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * 360 - 90;
        const outerPos = polarToCartesian(centerX, centerY, maxRadius, angle);
        svg += `  <line x1="${centerX}" y1="${centerY}" x2="${outerPos.x}" y2="${outerPos.y}" stroke="#e0e0e0" stroke-width="1" />\n`;
      }
      
      const dataPoints = data.values.map((value, i) => {
        const angle = (i / count) * 360 - 90;
        const radius = (value / maxValue) * maxRadius;
        const pos = polarToCartesian(centerX, centerY, radius, angle);
        return { x: pos.x, y: pos.y, value, angle };
      });
      
      let polygonPoints = dataPoints.map(p => `${p.x},${p.y}`).join(' ');
      svg += `  <polygon points="${polygonPoints}" fill="${colors[0]}" fill-opacity="0.2" stroke="${colors[0]}" stroke-width="2" />\n`;
      
      dataPoints.forEach((p, i) => {
        const color = colors[i % colors.length];
        svg += `  <circle cx="${p.x}" cy="${p.y}" r="5" fill="white" stroke="${color}" stroke-width="3" />\n`;
        
        if (showValues) {
          const labelOffset = 15;
          const labelPos = polarToCartesian(p.x, p.y, labelOffset, p.angle + 90);
          svg += `  <text x="${labelPos.x}" y="${labelPos.y}" text-anchor="middle" fill="#333" font-size="11" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${p.value}</text>\n`;
        }
      });
      
      if (showLabels) {
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * 360 - 90;
          const labelRadius = maxRadius + 25;
          const pos = polarToCartesian(centerX, centerY, labelRadius, angle);
          const displayLabel = truncateLabel(data.labels[i], MAX_LABEL_WIDTH);
          const hasEllipsis = displayLabel !== data.labels[i];
          
          let textAnchor = 'middle';
          const normalizedAngle = (angle + 90 + 360) % 360;
          if (normalizedAngle > 10 && normalizedAngle < 170) {
            textAnchor = 'start';
          } else if (normalizedAngle > 190 && normalizedAngle < 350) {
            textAnchor = 'end';
          }
          
          svg += `  <text x="${pos.x}" y="${pos.y + 4}" text-anchor="${textAnchor}" fill="#666" font-size="12" font-family="system-ui, -apple-system, sans-serif"`;
          if (hasEllipsis) {
            svg += ` title="${data.labels[i].replace(/"/g, '&quot;')}"`;
          }
          svg += `>${displayLabel}</text>\n`;
        }
      }
    }
    
  } else {
    const padding = calculateOptimalPadding(data, DEFAULT_PADDING, autoAdjustPadding);
    
    const chartArea = {
      x: padding.left,
      y: padding.top,
      width: width - padding.left - padding.right,
      height: height - padding.top - padding.bottom
    };

    const maxValue = Math.max(...data.values, 1);
    const labelCount = data.labels.length;
    const shouldRotate = labelCount > LABEL_ROTATION_THRESHOLD;

    svg += `  <rect x="${chartArea.x}" y="${chartArea.y}" width="${chartArea.width}" height="${chartArea.height}" fill="#fafafa" rx="4" />\n`;

    if (title) {
      svg += `  <text x="${width / 2}" y="30" text-anchor="middle" fill="#333" font-size="18" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${title}</text>\n`;
    }

    if (showGrid) {
      const lines = 5;
      for (let i = 0; i <= lines; i++) {
        const y = chartArea.y + chartArea.height - (i / lines) * chartArea.height;
        const value = (i / lines) * maxValue;
        
        svg += `  <line x1="${chartArea.x}" y1="${y}" x2="${chartArea.x + chartArea.width}" y2="${y}" stroke="#e0e0e0" stroke-width="1" />\n`;
        svg += `  <text x="${chartArea.x - 10}" y="${y + 4}" text-anchor="end" fill="#666" font-size="12" font-family="system-ui, -apple-system, sans-serif">${Math.round(value)}</text>\n`;
      }
    }

    if (showLabels) {
      const count = data.labels.length;
      const barWidth = chartArea.width / (count + 1);
      const baseY = chartArea.y + chartArea.height + 20;
      const adjustedY = shouldRotate ? baseY + 15 : baseY;
      
      for (let i = 0; i < count; i++) {
        const x = chartArea.x + barWidth * (i + 0.5);
        const displayLabel = truncateLabel(data.labels[i], MAX_LABEL_WIDTH);
        const hasEllipsis = displayLabel !== data.labels[i];
        
        if (shouldRotate) {
          svg += `  <text x="${x}" y="${adjustedY}" text-anchor="end" fill="#666" font-size="12" font-family="system-ui, -apple-system, sans-serif" transform="rotate(-45, ${x}, ${adjustedY})"`;
          if (hasEllipsis) {
            svg += ` title="${data.labels[i].replace(/"/g, '&quot;')}"`;
          }
          svg += `>${displayLabel}</text>\n`;
        } else {
          svg += `  <text x="${x}" y="${adjustedY}" text-anchor="middle" fill="#666" font-size="12" font-family="system-ui, -apple-system, sans-serif"`;
          if (hasEllipsis) {
            svg += ` title="${data.labels[i].replace(/"/g, '&quot;')}"`;
          }
          svg += `>${displayLabel}</text>\n`;
        }
      }
    }

    if (type === 'bar') {
      const count = data.values.length;
      const barWidth = chartArea.width / (count * 2);
      const gap = barWidth / 2;

      for (let i = 0; i < count; i++) {
        const value = data.values[i];
        const barHeight = (value / maxValue) * chartArea.height;
        const x = chartArea.x + gap + i * (barWidth + gap);
        const y = chartArea.y + chartArea.height - barHeight;
        const color = colors[i % colors.length];

        svg += `  <rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="${color}" rx="4" />\n`;

        if (showValues) {
          svg += `  <text x="${x + barWidth / 2}" y="${y - 10}" text-anchor="middle" fill="#333" font-size="12" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${value}</text>\n`;
        }
      }
    } else {
      const count = data.values.length;
      const points = data.values.map((value, i) => {
        const x = chartArea.x + (chartArea.width / (count > 1 ? count - 1 : 1)) * (count > 1 ? i : 0.5);
        const y = chartArea.y + chartArea.height - (value / maxValue) * chartArea.height;
        return { x, y, value };
      });

      if (points.length > 0) {
        let areaPath = `M ${points[0].x} ${chartArea.y + chartArea.height}`;
        points.forEach(p => {
          areaPath += ` L ${p.x} ${p.y}`;
        });
        areaPath += ` L ${points[points.length - 1].x} ${chartArea.y + chartArea.height} Z`;
        svg += `  <path d="${areaPath}" fill="url(#lineGradient)" opacity="0.8" />\n`;

        if (points.length === 1) {
          const p = points[0];
          svg += `  <line x1="${p.x}" y1="${chartArea.y + chartArea.height}" x2="${p.x}" y2="${p.y}" stroke="${colors[0]}" stroke-width="3" stroke-linecap="round" />\n`;
        } else {
          const linePath = generateSplinePath(points);
          svg += `  <path d="${linePath}" fill="none" stroke="${colors[0]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />\n`;
        }

        points.forEach((p, i) => {
          svg += `  <circle cx="${p.x}" cy="${p.y}" r="5" fill="white" stroke="${colors[i % colors.length]}" stroke-width="3" />\n`;

          if (showValues) {
            svg += `  <text x="${p.x}" y="${p.y - 15}" text-anchor="middle" fill="#333" font-size="12" font-weight="bold" font-family="system-ui, -apple-system, sans-serif">${p.value}</text>\n`;
          }
        });
      }
    }
  }

  svg += `</svg>\n`;
  return svg;
}

function showHelp() {
  console.log(`
ChartLib CLI - SVG 图表生成工具 v1.2.0

用法:
  chartmaker [选项] <csv文件>

选项:
  --type, -t         图表类型: bar (柱状图), line (折线图), pie (饼图), radar (雷达图)
                     默认: bar

  --width, -w        图表宽度 (像素)
                     默认: 800

  --height           图表高度 (像素)
                     默认: 400

  --output, -o       输出 SVG 文件路径
                     默认: 输入文件名 + .svg

  --title            图表标题
                     默认: 无标题

  --colors           颜色列表 (逗号分隔的十六进制颜色值)
                     默认: #FF5722,#2196F3,#4CAF50,...

  --no-grid          隐藏背景网格 (雷达图)
                     默认: 显示

  --no-labels        隐藏标签
                     默认: 显示

  --no-values        隐藏数值
                     默认: 显示

  --no-auto-padding  禁用自动边距调整 (柱状图/折线图)
                     默认: 启用

  --help             显示此帮助信息

  --version, -v      显示版本号

CSV 格式要求:
  CSV 文件必须包含 "label" 和 "value" 两列 (不区分大小写)。

  列名校验规则:
  ✅ 必须包含 "label" 和 "value" 列
  ✅ 列名不能重复
  ✅ 数据行不能有空的 label 或 value
  ✅ value 必须是有效的非负数字

  示例 CSV:
    label,value
    1月,65
    2月,42
    3月,78
    4月,55
    5月,90
    6月,68

使用示例:
  1. 基本用法:
     chartmaker data.csv

  2. 指定图表类型和输出:
     chartmaker -t line -o result.svg data.csv

  3. 生成饼图:
     chartmaker -t pie -o pie-chart.svg --title "销售占比" data.csv

  4. 生成雷达图:
     chartmaker -t radar -o radar-chart.svg --title "能力分析" data.csv

  5. 完整参数:
     chartmaker -w 1000 -h 600 --title "销售数据" --colors "#FF5722,#2196F3" data.csv

  6. 隐藏网格和数值:
     chartmaker --no-grid --no-values data.csv

  7. 自定义标题和类型:
     chartmaker --title "年度业绩" -t line sales.csv

`);
}

function showVersion() {
  console.log('ChartLib CLI v1.2.0');
}

function error(message) {
  console.error(`错误: ${message}`);
  console.log('\n使用 --help 查看帮助信息');
  process.exit(1);
}

function main() {
  const args = process.argv.slice(2);
  const options = parseArgs(args);

  if (options.version) {
    showVersion();
    process.exit(0);
  }

  if (options.help) {
    showHelp();
    process.exit(0);
  }

  if (!options.input) {
    error('请指定输入 CSV 文件');
  }

  if (!fs.existsSync(options.input)) {
    error(`文件不存在: ${options.input}`);
  }

  if (!['bar', 'line', 'pie', 'radar'].includes(options.type)) {
    error(`无效的图表类型: ${options.type} (支持: bar, line, pie, radar)`);
  }

  if (options.width <= 0 || options.height <= 0) {
    error('宽度和高度必须大于 0');
  }

  try {
    const csvContent = fs.readFileSync(options.input, 'utf-8');
    const data = parseCSV(csvContent);

    if (data.labels.length === 0 || data.values.length === 0) {
      error('CSV 文件中没有有效数据');
    }

    const svg = generateSVG(data, options);

    let outputPath = options.output;
    if (!outputPath) {
      const basename = path.basename(options.input, path.extname(options.input));
      outputPath = path.join(path.dirname(options.input), `${basename}.svg`);
    }

    fs.writeFileSync(outputPath, svg, 'utf-8');

    function getTypeName(type) {
      const names = {
        'bar': '柱状图',
        'line': '折线图',
        'pie': '饼图',
        'radar': '雷达图'
      };
      return names[type] || type;
    }

    console.log(`\n✅ 图表已成功生成!`);
    console.log(`   输入文件: ${options.input}`);
    console.log(`   输出文件: ${outputPath}`);
    console.log(`   图表类型: ${getTypeName(options.type)}`);
    console.log(`   数据点数: ${data.labels.length}`);
    console.log(`   尺寸: ${options.width} x ${options.height}`);
    if (options.title) {
      console.log(`   标题: ${options.title}`);
    }
    console.log('');

  } catch (err) {
    error(err.message);
  }
}

main();
