(function() {
  'use strict';

  const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
  
  let chart = null;
  let currentType = 'bar';
  let currentData = null;

  function generateRandomData(count = 7) {
    const labels = [];
    const values = [];
    
    const startMonth = Math.floor(Math.random() * (12 - count + 1));
    for (let i = 0; i < count; i++) {
      labels.push(MONTHS[startMonth + i]);
      values.push(Math.floor(Math.random() * 90) + 10);
    }
    
    return { labels, values };
  }

  function updateDataTable(data) {
    const table = document.getElementById('dataTable');
    if (!table) return;
    
    table.innerHTML = '';
    
    data.labels.forEach((label, i) => {
      const item = document.createElement('div');
      item.className = 'data-item';
      item.innerHTML = `
        <span class="data-label">${label}</span>
        <span class="data-value">${data.values[i]}</span>
      `;
      table.appendChild(item);
    });
  }

  function getTypeName(type) {
    const names = {
      'bar': '柱状图',
      'line': '折线图',
      'pie': '饼图',
      'radar': '雷达图'
    };
    return names[type] || type;
  }

  function updateTypeIndicator() {
    const typeText = getTypeName(currentType);
    document.getElementById('currentType').textContent = typeText;
    document.getElementById('typeBadge').textContent = typeText;
  }

  function updateTypeButtons() {
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.classList.remove('active');
      if (btn.dataset.type === currentType) {
        btn.classList.add('active');
      }
    });
  }

  function updateDataCount() {
    if (currentData) {
      document.getElementById('dataCount').textContent = currentData.labels.length;
    }
  }

  function showToast(message) {
    const existingToast = document.querySelector('.toast');
    if (existingToast) {
      existingToast.remove();
    }
    
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });
    
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    }, 2000);
  }

  function initChart() {
    currentData = generateRandomData(7);
    
    chart = new ChartLib({
      container: '#chartContainer',
      width: 800,
      height: 400,
      type: 'bar',
      data: currentData,
      options: {
        title: '月度销售数据',
        animate: true,
        duration: 600,
        colors: ['#FF5722', '#2196F3', '#4CAF50', '#9C27B0', '#FF9800', '#00BCD4', '#E91E63'],
        showGrid: true,
        showLabels: true,
        showValues: true,
        padding: { top: 60, right: 40, bottom: 70, left: 60 }
      }
    });
    
    updateDataTable(currentData);
    updateTypeIndicator();
    updateDataCount();
  }

  function handleTypeChange(type) {
    if (currentType === type) return;
    currentType = type;
    chart.setType(type);
    updateTypeIndicator();
    updateTypeButtons();
    showToast(`已切换为${getTypeName(type)}`);
  }

  function handleRefreshData() {
    currentData = generateRandomData(7);
    chart.updateData(currentData);
    updateDataTable(currentData);
    updateDataCount();
    showToast('数据已刷新');
  }

  function handleExportSVG() {
    const svgString = chart.getSVG();
    const blob = new Blob([svgString], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `chart-${currentType}-${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    showToast('SVG 已导出');
  }

  function handleCopyCode() {
    const codeBlock = document.querySelector('.code-block code');
    if (!codeBlock) return;
    
    const code = codeBlock.textContent;
    
    navigator.clipboard.writeText(code)
      .then(() => {
        showToast('代码已复制到剪贴板');
        const btn = document.getElementById('copyCode');
        const originalText = btn.textContent;
        btn.textContent = '已复制';
        setTimeout(() => {
          btn.textContent = originalText;
        }, 1500);
      })
      .catch(() => {
        showToast('复制失败，请手动复制');
      });
  }

  function bindEvents() {
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', function() {
        handleTypeChange(this.dataset.type);
      });
    });
    document.getElementById('refreshData').addEventListener('click', handleRefreshData);
    document.getElementById('exportSVG').addEventListener('click', handleExportSVG);
    document.getElementById('copyCode').addEventListener('click', handleCopyCode);
  }

  document.addEventListener('DOMContentLoaded', function() {
    initChart();
    updateTypeButtons();
    bindEvents();
  });

})();
